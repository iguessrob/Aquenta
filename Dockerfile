FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY AquentaLibrary/AquentaLibrary.sln AquentaLibrary/
COPY AquentaLibrary/AquentaLibrary/AquentaLibrary.csproj AquentaLibrary/AquentaLibrary/
COPY AquentaLibrary/AquentaAPI/AquentaAPI.csproj AquentaLibrary/AquentaAPI/
RUN dotnet restore AquentaLibrary/AquentaAPI/AquentaAPI.csproj

COPY AquentaLibrary/ AquentaLibrary/
RUN dotnet publish AquentaLibrary/AquentaAPI/AquentaAPI.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app

ENV ASPNETCORE_ENVIRONMENT=Production
ENV PORT=8080
EXPOSE 8080

COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["dotnet", "AquentaAPI.dll"]
