#include "resection.hpp"

#include <cmath>
#include <optional>
#include <stdexcept>
#include <unordered_set>
#include <utility>

namespace surveytool::resection {
namespace {

constexpr double fullTurnRadians = 6.28318530717958647692;

struct LocalTarget {
    double east;
    double north;
    double height;
};

void validateInputs(const std::vector<ControlPoint>& controls,
                    const std::vector<Observation>& observations,
                    const MatchLimits& limits) {
    if (!std::isfinite(limits.maxHorizontalResidualMetres) ||
        limits.maxHorizontalResidualMetres <= 0.0 ||
        !std::isfinite(limits.maxVerticalResidualMetres) ||
        limits.maxVerticalResidualMetres <= 0.0 || limits.maxCandidateChecks == 0) {
        throw std::invalid_argument("Supply positive finite tolerances and a search limit.");
    }

    std::unordered_set<std::string> ids;
    for (const auto& point : controls) {
        if (point.id.empty() || !ids.insert(point.id).second ||
            !std::isfinite(point.eastingMetres) || !std::isfinite(point.northingMetres) ||
            !std::isfinite(point.elevationMetres)) {
            throw std::invalid_argument("Control points need unique IDs and finite E, N and RL.");
        }
    }

    for (const auto& observation : observations) {
        if (!std::isfinite(observation.horizontalDirectionRadians) ||
            !std::isfinite(observation.horizontalGridDistanceMetres) ||
            observation.horizontalGridDistanceMetres <= 0.0 ||
            !std::isfinite(observation.markHeightDifferenceMetres)) {
            throw std::invalid_argument("Each shot needs a direction, positive grid distance and finite height difference.");
        }
    }
}

std::optional<Candidate> fitCandidate(const std::vector<LocalTarget>& local,
                                      const std::vector<ControlPoint>& controls,
                                      const std::vector<std::size_t>& assignment,
                                      const MatchLimits& limits) {
    double meanLocalE = 0.0, meanLocalN = 0.0;
    double meanGridE = 0.0, meanGridN = 0.0, stationRL = 0.0;
    const double count = static_cast<double>(local.size());
    for (std::size_t i = 0; i < local.size(); ++i) {
        const auto& point = controls[assignment[i]];
        meanLocalE += local[i].east / count;
        meanLocalN += local[i].north / count;
        meanGridE += point.eastingMetres / count;
        meanGridN += point.northingMetres / count;
        stationRL += (point.elevationMetres - local[i].height) / count;
    }

    // Fit a rotation and translation in the grid, with scale fixed by the input.
    double dot = 0.0, cross = 0.0;
    for (std::size_t i = 0; i < local.size(); ++i) {
        const auto& point = controls[assignment[i]];
        const double x = local[i].east - meanLocalE;
        const double y = local[i].north - meanLocalN;
        const double east = point.eastingMetres - meanGridE;
        const double north = point.northingMetres - meanGridN;
        dot += x * east + y * north;
        cross += y * east - x * north;
    }
    if (!std::isfinite(dot) || !std::isfinite(cross) || (dot == 0.0 && cross == 0.0)) {
        return std::nullopt;
    }

    const double yaw = std::atan2(cross, dot);
    const double c = std::cos(yaw), s = std::sin(yaw);
    Candidate estimate{
        meanGridE - c * meanLocalE - s * meanLocalN,
        meanGridN + s * meanLocalE - c * meanLocalN,
        stationRL,
        yaw < 0.0 ? yaw + fullTurnRadians : yaw,
        {},
    };
    estimate.matches.reserve(local.size());
    for (std::size_t i = 0; i < local.size(); ++i) {
        const auto& point = controls[assignment[i]];
        const double predictedE = estimate.eastingMetres + c * local[i].east + s * local[i].north;
        const double predictedN = estimate.northingMetres - s * local[i].east + c * local[i].north;
        const double horizontal = std::hypot(predictedE - point.eastingMetres,
                                             predictedN - point.northingMetres);
        const double vertical = estimate.elevationMetres + local[i].height - point.elevationMetres;
        if (!(horizontal <= limits.maxHorizontalResidualMetres &&
              std::abs(vertical) <= limits.maxVerticalResidualMetres)) {
            return std::nullopt;
        }
        estimate.matches.push_back({point.id, horizontal, vertical});
    }
    return estimate;
}

double distance(const LocalTarget& a, const LocalTarget& b) {
    return std::hypot(a.east - b.east, a.north - b.north);
}

} // namespace

MatchResult matchControls(const std::vector<ControlPoint>& controls,
                          const std::vector<Observation>& observations,
                          const MatchLimits& limits) {
    validateInputs(controls, observations, limits);
    if (observations.size() < 2) return {Status::insufficientObservations, {}};
    if (controls.size() < observations.size()) return {Status::noMatch, {}};

    std::vector<LocalTarget> local;
    local.reserve(observations.size());
    for (const auto& shot : observations) {
        local.push_back({shot.horizontalGridDistanceMetres * std::sin(shot.horizontalDirectionRadians),
                         shot.horizontalGridDistanceMetres * std::cos(shot.horizontalDirectionRadians),
                         shot.markHeightDifferenceMetres});
    }

    // Try the widest measured baseline first to narrow the candidate assignments.
    std::size_t first = 0, second = 1;
    double longest = 0.0;
    for (std::size_t i = 0; i < local.size(); ++i) {
        for (std::size_t j = i + 1; j < local.size(); ++j) {
            const double baseline = distance(local[i], local[j]);
            if (baseline > longest) {
                longest = baseline;
                first = i;
                second = j;
            }
        }
    }
    if (longest <= 2.0 * limits.maxHorizontalResidualMetres) {
        return {Status::insufficientSeparation, {}};
    }

    std::vector<std::size_t> order{first, second};
    for (std::size_t i = 0; i < local.size(); ++i) {
        if (i != first && i != second) order.push_back(i);
    }

    std::vector<std::size_t> assignment(local.size());
    std::vector<bool> used(controls.size(), false);
    std::vector<Candidate> candidates;
    std::size_t checks = 0;
    bool limitReached = false;

    const auto search = [&](const auto& self, std::size_t depth) -> void {
        if (depth == order.size()) {
            auto estimate = fitCandidate(local, controls, assignment, limits);
            if (estimate) candidates.push_back(std::move(*estimate));
            return;
        }

        const std::size_t i = order[depth];
        for (std::size_t p = 0; p < controls.size(); ++p) {
            if (checks == limits.maxCandidateChecks) {
                limitReached = true;
                return;
            }
            ++checks;
            if (used[p]) continue;

            const auto& point = controls[p];
            bool compatible = true;
            for (std::size_t d = 0; d < depth; ++d) {
                const std::size_t j = order[d];
                const auto& other = controls[assignment[j]];
                const double gridDistance = std::hypot(point.eastingMetres - other.eastingMetres,
                                                        point.northingMetres - other.northingMetres);
                const double gridHeightDifference = point.elevationMetres - other.elevationMetres;
                const double shotHeightDifference = local[i].height - local[j].height;
                // Both endpoints contribute to the error of a relative measurement.
                const bool horizontalFits = std::abs(gridDistance - distance(local[i], local[j])) <=
                                            2.0 * limits.maxHorizontalResidualMetres;
                const bool verticalFits = std::abs(gridHeightDifference - shotHeightDifference) <=
                                          2.0 * limits.maxVerticalResidualMetres;
                if (!horizontalFits || !verticalFits) {
                    compatible = false;
                    break;
                }
            }
            if (!compatible) continue;

            assignment[i] = p;
            used[p] = true;
            self(self, depth + 1);
            used[p] = false;
            if (limitReached || candidates.size() == 2) return;
        }
    };
    search(search, 0);

    if (limitReached) return {Status::searchLimitReached, {}};
    if (candidates.empty()) return {Status::noMatch, {}};
    return {candidates.size() == 2 ? Status::ambiguous : Status::matched, std::move(candidates)};
}

} // namespace surveytool::resection
