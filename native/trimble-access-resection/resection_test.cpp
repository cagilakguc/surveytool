#include "resection.hpp"

#include <cassert>
#include <cmath>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <vector>

using namespace surveytool::resection;

namespace {

constexpr double pi = 3.14159265358979323846;
constexpr double arcSecond = pi / (180.0 * 3600.0);

Observation observe(const ControlPoint& station, const ControlPoint& mark, double yaw) {
    const double east = mark.eastingMetres - station.eastingMetres;
    const double north = mark.northingMetres - station.northingMetres;
    return {std::atan2(east, north) - yaw,
            std::hypot(east, north),
            mark.elevationMetres - station.elevationMetres};
}

} // namespace

int main() {
    const ControlPoint knownStation{"CHECK", 1750124.4, 5910049.3, 17.25};
    const double yaw = 351.0 * pi / 180.0;
    const MatchLimits limits{0.008, 0.008, 10000};
    const std::vector<ControlPoint> controls{
        {"CP01", 1750062.0, 5910043.0, 20.42},
        {"CP02", 1750131.0, 5910118.0, 18.36},
        {"CP03", 1750175.0, 5910022.0, 18.88},
        {"CP04", 1750102.0, 5909987.0, 14.80},
        {"CP05", 1750096.0, 5910170.0, 14.15},
        {"CP06", 1750039.0, 5910069.0, 21.50},
    };

    // The solver receives only the reduced shots. Their true names are available to the test.
    const std::vector<std::size_t> observedOrder{2, 0, 3, 1};
    std::vector<Observation> shots;
    for (std::size_t i = 0; i < observedOrder.size(); ++i) {
        auto shot = observe(knownStation, controls[observedOrder[i]], yaw);
        const double sign = i % 2 == 0 ? 1.0 : -1.0;
        shot.horizontalDirectionRadians += sign * 2.0 * arcSecond;
        shot.horizontalGridDistanceMetres += sign * 0.0015;
        shot.markHeightDifferenceMetres += sign * 0.002;
        shots.push_back(shot);
    }

    const auto collecting = matchControls(controls, {shots.front()}, limits);
    assert(collecting.status == Status::insufficientObservations);
    assert(collecting.candidates.empty());

    const auto result = matchControls(controls, shots, limits);
    assert(result.status == Status::matched);
    assert(result.candidates.size() == 1);
    const auto& station = result.candidates.front();
    assert(station.matches.size() == observedOrder.size());
    for (std::size_t i = 0; i < observedOrder.size(); ++i) {
        assert(station.matches[i].controlId == controls[observedOrder[i]].id);
        assert(station.matches[i].horizontalResidualMetres <= limits.maxHorizontalResidualMetres);
        assert(std::abs(station.matches[i].verticalResidualMetres) <= limits.maxVerticalResidualMetres);
    }
    assert(std::hypot(station.eastingMetres - knownStation.eastingMetres,
                      station.northingMetres - knownStation.northingMetres) < 0.004);
    assert(std::abs(station.elevationMetres - knownStation.elevationMetres) < 0.004);
    assert(std::abs(station.orientationRadians - yaw) < 5.0 * arcSecond);

    // Congruent groups in different parts of a corridor are both plausible.
    auto repeated = controls;
    for (const auto index : observedOrder) {
        const auto& point = controls[index];
        repeated.push_back({point.id + "-COPY", point.eastingMetres + 500.0,
                            point.northingMetres + 20.0, point.elevationMetres + 1.0});
    }
    const auto ambiguous = matchControls(repeated, shots, limits);
    assert(ambiguous.status == Status::ambiguous);
    assert(ambiguous.candidates.size() == 2);
    assert(std::abs(ambiguous.candidates[0].eastingMetres -
                    ambiguous.candidates[1].eastingMetres) > 499.0);

    // A fifth sight can distinguish groups without selecting any point IDs.
    auto extraShot = shots;
    extraShot.push_back(observe(knownStation, controls[4], yaw));
    const auto resolved = matchControls(repeated, extraShot, limits);
    assert(resolved.status == Status::matched);
    assert(resolved.candidates[0].matches.back().controlId == "CP05");

    const auto limited = matchControls(repeated, shots, {0.008, 0.008, 2});
    assert(limited.status == Status::searchLimitReached);
    assert(limited.candidates.empty());

    // An incomplete search cannot report a unique match, even after finding a fit.
    const std::vector<ControlPoint> firstTwo{controls[0], controls[1]};
    const std::vector<Observation> firstTwoShots{
        observe(knownStation, controls[0], yaw), observe(knownStation, controls[1], yaw),
    };
    assert(matchControls(firstTwo, firstTwoShots, limits).status == Status::matched);
    const auto incomplete = matchControls(firstTwo, firstTwoShots, {0.008, 0.008, 3});
    assert(incomplete.status == Status::searchLimitReached);
    assert(incomplete.candidates.empty());

    auto badShot = shots;
    badShot[0].horizontalGridDistanceMetres += 2.0;
    assert(matchControls(controls, badShot, limits).status == Status::noMatch);
    badShot = shots;
    badShot[0].markHeightDifferenceMetres += 0.5;
    assert(matchControls(controls, badShot, limits).status == Status::noMatch);

    const auto poorSeparation = matchControls(controls, {shots[0], shots[0]}, limits);
    assert(poorSeparation.status == Status::insufficientSeparation);

    const std::vector<ControlPoint> reflection{
        {"R1", -10.0, 0.0, 0.0}, {"R2", 0.0, 20.0, 2.0}, {"R3", 0.0, 0.0, 1.0},
    };
    const ControlPoint reflectionStation{"S", -3.0, -5.0, 0.5};
    const std::vector<Observation> original{
        observe(reflectionStation, {"P1", 10.0, 0.0, 0.0}, 0.0),
        observe(reflectionStation, {"P2", 0.0, 20.0, 2.0}, 0.0),
        observe(reflectionStation, {"P3", 0.0, 0.0, 1.0}, 0.0),
    };
    assert(matchControls(reflection, original, limits).status == Status::noMatch);

    auto invalid = shots;
    invalid[0].horizontalDirectionRadians = std::numeric_limits<double>::quiet_NaN();
    bool rejected = false;
    try {
        matchControls(controls, invalid, limits);
    } catch (const std::invalid_argument&) {
        rejected = true;
    }
    assert(rejected);

    std::cout << "Native resection matching passed for unordered shots, repeated control geometry, "
                 "an additional check shot, search limits and invalid inputs.\n";
}
