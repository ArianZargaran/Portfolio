export function WeatherAttribution({ home = false }: { home?: boolean }) {
  return (
    <footer
      className={home ? "weather-attribution--home" : "weather-attribution"}
    >
      <p>
        <a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>{" "}
        (adapted for this scene), licensed under{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
        Location data from <a href="https://www.geonames.org/">GeoNames</a>.
      </p>
    </footer>
  );
}
