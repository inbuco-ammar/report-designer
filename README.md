# Print designs: working example

A report and document designer for a multi-tenant system. The plan and the merge steps are in [PLAN.md](PLAN.md).

Needs .NET SDK 10, Node 22, and Google Chrome (it makes the PDF files).

## Run

```powershell
npm --prefix frontend install
```
```powershell
npm --prefix frontend run build
```
```powershell
dotnet run --project backend/src/ExampleHost
```

Open http://localhost:5080. The list at the top of the menu switches between the platform admin and two tenants. There are no passwords: this sign-in is for the example only and works only in Development.

Sample data is created on first run in `backend/src/ExampleHost/App_Data`. To start again, stop the example and delete that folder.

## Check

```powershell
dotnet test backend/tests/PrintDesigns.Tests
```
```powershell
npm --prefix frontend test
```

## Oracle table scripts

```powershell
dotnet run --project backend/src/ExampleHost -- --oracle-script ../../oracle
```
