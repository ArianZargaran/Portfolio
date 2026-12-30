export function WeatherAttribution({
  home = false,
  menuClassName,
}: {
  home?: boolean;
  menuClassName?: string;
}) {
  return (
    <footer
      className={
        menuClassName ??
        (home ? "weather-attribution--home" : "weather-attribution")
      }
      {...(menuClassName ? { "data-menu-credit": "" } : {})}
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
