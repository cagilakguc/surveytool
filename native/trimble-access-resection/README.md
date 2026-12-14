# Auto resection for Trimble Access

`matchControls` identifies the control points behind anonymous total-station readings. Call it after each reading. A unique result contains the point IDs in shot order and a preliminary station position, grid orientation and residuals. An ambiguous result contains two valid assignments, so the operator can add another sight.

## Survey Core integration

The target is an Android add-in for a TSC5 with Trimble Access 2024.11 and a Trimble S7. The controller build requires the corresponding Trimble Access SDK, developer access, and test-device authorization. [Trimble Access SDK setup](https://sites.google.com/trimble.com/trimbleaccess-sdk/getting-started)

The Measure action supplies one shot to the matcher. Convert the supported Survey Core measurement to a clockwise circle angle in radians, a horizontal distance reduced to the job grid in metres, and a mark-to-mark height difference in metres. Apply the instrument and target heights and the job's measurement corrections before matching. Supply surveyed control in the same grid and height reference. Configure tolerances for the job and instrument.

Pass matched observations to Survey Core's standard resection for the station calculation and storage. Present the assignment and residuals for operator review. Record field verification with an independent control shot. [Total station measurements](https://sites.google.com/trimble.com/scapi-guide-24-00/Survey-Core-Plugin-API/API-classes-and-functions/tsc-TsModes) · [Standard resection](https://sites.google.com/trimble.com/scapi-guide-24-00/Survey-Core-Plugin-API/API-classes-and-functions/tsc-StationCalculationBase/tsc-StationCalcStandardResection)

## Verify the matcher

Run from this directory with a C++17 compiler.

```sh
g++ -std=c++17 -Wall -Wextra -Wpedantic -Werror resection.cpp resection_test.cpp -o /tmp/surveytool-resection-test
/tmp/surveytool-resection-test
```
