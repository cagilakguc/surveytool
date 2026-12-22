#pragma once

#include <cstddef>
#include <string>
#include <vector>

namespace surveytool::resection {

struct ControlPoint {
    std::string id;
    double eastingMetres;
    double northingMetres;
    double elevationMetres;
};

struct Observation {
    // Clockwise horizontal circle direction measured at the instrument.
    double horizontalDirectionRadians;
    double horizontalGridDistanceMetres;
    // Target mark elevation minus station mark elevation, after height corrections.
    double markHeightDifferenceMetres;
};

struct MatchLimits {
    double maxHorizontalResidualMetres;
    double maxVerticalResidualMetres;
    std::size_t maxCandidateChecks;
};

struct ObservationMatch {
    std::string controlId;
    double horizontalResidualMetres;
    double verticalResidualMetres;
};

struct Candidate {
    double eastingMetres;
    double northingMetres;
    double elevationMetres;
    // Add to an instrument direction to obtain the grid bearing.
    double orientationRadians;
    std::vector<ObservationMatch> matches;
};

enum class Status {
    insufficientObservations,
    insufficientSeparation,
    noMatch,
    ambiguous,
    searchLimitReached,
    matched,
};

struct MatchResult {
    Status status;
    // One candidate for a match, two witnesses for ambiguity.
    std::vector<Candidate> candidates;
};

// Observations and control must use the same grid and height reference. Each
// observation describes a distinct target mark. Matches follow observation order.
MatchResult matchControls(
    const std::vector<ControlPoint>& controls,
    const std::vector<Observation>& observations,
    const MatchLimits& limits);

} // namespace surveytool::resection
