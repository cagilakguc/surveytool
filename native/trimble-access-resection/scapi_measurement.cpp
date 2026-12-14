#include "scapi_measurement.hpp"

#include <cmath>
#include <stdexcept>

namespace surveytool::resection {

std::optional<ScapiShot> measureForResection(
    tsc_StationSetup& station, tsc_TsModes& modes, double groundToGridScale) {
    if (!std::isfinite(groundToGridScale) || groundToGridScale <= 0.0) {
        throw std::invalid_argument("Supply a positive ground-to-grid scale from the job.");
    }
    if (!station.InProgress() || modes.InProgress()) return std::nullopt;

    modes.PopulateTargetFromCurrentTarget();
    const auto raw = modes.Measure(tsmt_AnglesAndDistance);
    if (modes.Failed() || !station.InProgress() || !raw.HasHorizontal() ||
        !raw.HasVertical() || !raw.HasDistance()) {
        return std::nullopt;
    }

    auto environment = modes.GetEnvironment();
    if (!environment.Station.Exists() || !environment.Station.SameStation(station.Station()) ||
        (!environment.Target.Exists() && !environment.Target.IsCurrentTarget())) {
        return std::nullopt;
    }
    const auto circle = tsc_UnorientedCircle::FromRawCircle(raw, environment);
    if (!circle.HasHA() || !circle.HasHorizontal() || !circle.HasVertical()) {
        return std::nullopt;
    }
    const double gridDistance = circle.HortzDist * groundToGridScale;
    if (!std::isfinite(gridDistance) || gridDistance <= 0.0 ||
        !std::isfinite(circle.HorzCircle) || !std::isfinite(circle.VertDist)) {
        return std::nullopt;
    }

    return ScapiShot{raw, environment, {circle.HorzCircle, gridDistance, circle.VertDist}};
}

} // namespace surveytool::resection
