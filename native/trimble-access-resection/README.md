# Auto resection for Trimble Access

`matchControls` identifies the control points behind anonymous total-station readings. Call it after each reading. A unique result contains the point IDs in shot order and a preliminary station position, grid orientation and residuals. An ambiguous result contains two valid assignments, so the operator can add another sight.

## Survey Core integration

The target is a TSC5 running Trimble Access 2024.11 (Survey Core 24.10.902) with a Trimble S7. Use the **24.10** Trimble Access SDK and the **ARM64** Android project template. The C++ matcher is tested independently. The measurement source uses SCAPI and still needs a build with the installed SDK and a controller test. [SCAPI 24.10 guide](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API)

### Build and install a test add-in

1. Register the Windows development machine and the TSC5 with Trimble's SDK team. The Windows Installation Manager **About** screen shows the computer unique ID. Trimble also requests the TSC5 serial number and an existing General Survey licence for the controller. [SDK request](https://sites.google.com/trimble.com/trimbleaccess-sdk/getting-started/sdk-request)
2. In Windows Installation Manager select **Trimble Access 2024.11**, **Emulator Updates** and **Tools → Survey Core API**. Use Visual Studio 2022 and the Android NDK specified for the SDK. Create and run the supplied sample add-in in the Windows emulator, then build the Android ARM64 sample. [SDK setup](https://sites.google.com/trimble.com/trimbleaccess-sdk/getting-started) · [Android build toolchain](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API/guides-setup-info/developing-for-android/android-build-toolchain)
3. Refresh the TSC5 developer licence in Installation Manager. Copy the sample's generated ZIP to `Trimble Data/System Files/plugins` on the controller, restart Access and select the add-in in its app picker. An ordinary production controller uses a Trimble-signed ZIP and a licence for the add-in. [Android installation](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API/guides-setup-info/installing-a-plugin-on-android-devices)

### Connect measurement and station setup

Add `resection.cpp` and `scapi_measurement.cpp` to the generated project using C++17. Use an existing total-station survey style with the connected S7. The station setup task should start the provisional standard resection with the actual instrument height and atmospheric settings, and abort it on cancellation. Trimble's **Automatic Station Setup** sample demonstrates the station setup and job interaction. [SDK samples](https://sites.google.com/trimble.com/trimbleaccess-sdk/sample-apps) · [Station setup](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API/API-classes-and-functions/tsc-StationSetup)

Call `measureForResection` once per Measure action with the provisional station, connected instrument's modes, and the scale from the reduced horizontal distance to the control grid. Keep each successful shot's raw circle and environment with its reduced observation. Run `matchControls` on the reduced observations and the job's surveyed 3D control points. Use a scale of `1` if Survey Core's reduced distance is already at the control grid scale. Verify the reduction against the test job, including target changes and face II, before relying on the matches. [SCAPI measurement](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API/API-classes-and-functions/tsc-TsModes) · [Circle reduction](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API/API-classes-and-functions/tsc-Coordinate/tsc-UnorientedCircle)

The app's Store action still needs to associate the original shots with the matched IDs and pass them as backsights to Survey Core's standard resection. Use the same job and station setup, allow review of the resolved IDs and final residuals, and use Survey Core to finish or abort the setup. In a test job, compare with a manual General Survey resection of the same control, check a separate control mark, and verify that cancellation leaves no completed station. [Standard resection](https://sites.google.com/trimble.com/scapi-guide-24-10/Survey-Core-Plugin-API/API-classes-and-functions/tsc-StationCalculationBase/tsc-StationCalcStandardResection)

## Verify the matcher

Run from this directory with a C++17 compiler.

```sh
g++ -std=c++17 -Wall -Wextra -Wpedantic -Werror resection.cpp resection_test.cpp -o /tmp/surveytool-resection-test
/tmp/surveytool-resection-test
```
