#pragma once

#include "resection.hpp"

#include <tsc_PluginApi.h>

#include <optional>

namespace surveytool::resection {

struct ScapiShot {
    tsc_RawCircle rawCircle;
    tsc_TsEnvironment environment;
    Observation reduced;
};

// Call from the station setup task with the connected instrument and selected target.
// The scale maps the reduced horizontal ground distance to the control point grid.
// A cancelled, failed or incomplete measurement returns no shot.
std::optional<ScapiShot> measureForResection(
    tsc_StationSetup& station, tsc_TsModes& modes, double groundToGridScale);

} // namespace surveytool::resection
