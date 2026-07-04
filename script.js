const state = {
  unit: localStorage.getItem("atmos-unit") || "c",
  location: null,
  forecast: null,
  weatherKind: "sun",
  animationFrame: null,
};

const fallbackLocation = {
  name: "New York",
  admin1: "New York",
  country: "United States",
  latitude: 40.7128,
  longitude: -74.006,
  timezone: "America/New_York",
};

const demoForecast = {
  current: {
    time: new Date().toISOString(),
    temperature_2m: 24,
    apparent_temperature: 26,
    relative_humidity_2m: 58,
    precipitation: 0,
    weather_code: 2,
    cloud_cover: 42,
    pressure_msl: 1013,
    wind_speed_10m: 14,
    wind_direction_10m: 235,
    wind_gusts_10m: 25,
  },
  hourly: makeDemoHourly(),
  daily: makeDemoDaily(),
};

const weatherCodes = new Map([
  [0, ["Clear", "sun"]],
  [1, ["Mainly clear", "sun"]],
  [2, ["Partly cloudy", "cloud"]],
  [3, ["Overcast", "cloud"]],
  [45, ["Fog", "fog"]],
  [48, ["Rime fog", "fog"]],
  [51, ["Light drizzle", "rain"]],
  [53, ["Drizzle", "rain"]],
  [55, ["Dense drizzle", "rain"]],
  [56, ["Freezing drizzle", "rain"]],
  [57, ["Freezing drizzle", "rain"]],
  [61, ["Light rain", "rain"]],
  [63, ["Rain", "rain"]],
  [65, ["Heavy rain", "rain"]],
  [66, ["Freezing rain", "rain"]],
  [67, ["Freezing rain", "rain"]],
  [71, ["Light snow", "snow"]],
  [73, ["Snow", "snow"]],
  [75, ["Heavy snow", "snow"]],
  [77, ["Snow grains", "snow"]],
  [80, ["Rain showers", "rain"]],
  [81, ["Rain showers", "rain"]],
  [82, ["Heavy showers", "rain"]],
  [85, ["Snow showers", "snow"]],
  [86, ["Heavy snow showers", "snow"]],
  [95, ["Thunderstorm", "storm"]],
  [96, ["Thunderstorm hail", "storm"]],
  [99, ["Thunderstorm hail", "storm"]],
]);

const els = {
  form: document.querySelector("#searchForm"),
  input: document.querySelector("#locationInput"),
  geoButton: document.querySelector("#geoButton"),
  unitButtons: document.querySelectorAll("[data-unit]"),
  status: document.querySelector("#statusMessage"),
  savedLocations: document.querySelector("#savedLocations"),
  locationName: document.querySelector("#locationName"),
  localTime: document.querySelector("#localTime"),
  conditionIcon: document.querySelector("#conditionIcon"),
  conditionText: document.querySelector("#conditionText"),
  currentTemp: document.querySelector("#currentTemp"),
  feelsLike: document.querySelector("#feelsLike"),
  highLow: document.querySelector("#highLow"),
  precipSummary: document.querySelector("#precipSummary"),
  windSummary: document.querySelector("#windSummary"),
  sceneLabel: document.querySelector("#sceneLabel"),
  dataSource: document.querySelector("#dataSource"),
  coordinates: document.querySelector("#coordinates"),
  windPointer: document.querySelector("#windPointer"),
  cloudCore: document.querySelector("#cloudCore"),
  hourlyChart: document.querySelector("#hourlyChart"),
  hourStrip: document.querySelector("#hourStrip"),
  metricGrid: document.querySelector("#metricGrid"),
  metricTemplate: document.querySelector("#metricTemplate"),
  dailyList: document.querySelector("#dailyList"),
  chartRange: document.querySelector("#chartRange"),
  skyCanvas: document.querySelector("#skyCanvas"),
};

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = els.input.value.trim();
  if (query) searchLocation(query);
});

els.geoButton.addEventListener("click", useCurrentLocation);

els.unitButtons.forEach((button) => {
  button.addEventListener("click", () => {
    state.unit = button.dataset.unit;
    localStorage.setItem("atmos-unit", state.unit);
    syncUnitButtons();
    render();
  });
});

window.addEventListener("resize", () => {
  drawHourlyChart();
  resizeSky();
});

init();

async function init() {
  syncUnitButtons();
  renderSavedLocations();
  const saved = getSavedLocations()[0];
  if (saved) {
    await loadWeather(saved);
    return;
  }
  await loadWeather(fallbackLocation);
}

async function searchLocation(query) {
  setStatus(`Searching for "${query}"...`);
  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", query);
    url.searchParams.set("count", "5");
    url.searchParams.set("language", "en");
    url.searchParams.set("format", "json");

    const response = await fetch(url);
    if (!response.ok) throw new Error("Location search failed");
    const data = await response.json();
    const result = data.results?.[0];
    if (!result) {
      setStatus("No matching location found. Try a nearby city or airport.");
      return;
    }
    await loadWeather(result);
  } catch (error) {
    console.error(error);
    setStatus("Live search is unavailable, so the app is showing demo weather.");
    await loadDemo(query);
  }
}

function useCurrentLocation() {
  if (!navigator.geolocation) {
    setStatus("Location access is not available in this browser.");
    return;
  }

  setStatus("Requesting your current location...");
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const location = {
        name: "Current location",
        country: "",
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        timezone: "auto",
      };
      await loadWeather(location);
    },
    () => setStatus("Location access was not allowed. Search by city instead."),
    { enableHighAccuracy: true, timeout: 9000, maximumAge: 300000 },
  );
}

async function loadWeather(location) {
  state.location = normalizeLocation(location);
  setStatus(`Loading forecast for ${formatLocationName(state.location)}...`);

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", state.location.latitude);
    url.searchParams.set("longitude", state.location.longitude);
    url.searchParams.set("timezone", state.location.timezone || "auto");
    url.searchParams.set(
      "current",
      [
        "temperature_2m",
        "relative_humidity_2m",
        "apparent_temperature",
        "precipitation",
        "weather_code",
        "cloud_cover",
        "pressure_msl",
        "wind_speed_10m",
        "wind_direction_10m",
        "wind_gusts_10m",
      ].join(","),
    );
    url.searchParams.set(
      "hourly",
      [
        "temperature_2m",
        "relative_humidity_2m",
        "precipitation_probability",
        "weather_code",
        "wind_speed_10m",
      ].join(","),
    );
    url.searchParams.set(
      "daily",
      [
        "weather_code",
        "temperature_2m_max",
        "temperature_2m_min",
        "sunrise",
        "sunset",
        "uv_index_max",
        "precipitation_probability_max",
        "wind_speed_10m_max",
      ].join(","),
    );
    url.searchParams.set("forecast_days", "7");

    const response = await fetch(url);
    if (!response.ok) throw new Error("Forecast request failed");
    state.forecast = await response.json();
    saveLocation(state.location);
    renderSavedLocations();
    setStatus(`Updated ${formatTime(new Date(), state.forecast.timezone, true)}.`);
    render();
  } catch (error) {
    console.error(error);
    state.forecast = demoForecast;
    setStatus("Live weather is unavailable, so the app is showing demo weather.");
    render();
  }
}

async function loadDemo(query) {
  state.location = {
    ...fallbackLocation,
    name: query || fallbackLocation.name,
  };
  state.forecast = demoForecast;
  render();
}

function render() {
  if (!state.location || !state.forecast) return;

  const current = state.forecast.current;
  const today = getDaily(0);
  const condition = getCondition(current.weather_code);
  state.weatherKind = condition.kind;

  els.locationName.textContent = formatLocationName(state.location);
  els.localTime.textContent = formatApiDateTime(current.time);
  els.conditionText.textContent = condition.label;
  els.conditionIcon.className = `weather-icon ${condition.kind}`;
  els.currentTemp.textContent = `${formatTemp(current.temperature_2m)}°`;
  els.feelsLike.textContent = `Feels like ${formatTemp(current.apparent_temperature)}°`;
  els.highLow.textContent = `H ${formatTemp(today.max)}° / L ${formatTemp(today.min)}°`;
  els.precipSummary.textContent = `Rain ${today.precip}%`;
  els.windSummary.textContent = `Wind ${formatSpeed(current.wind_speed_10m)}`;
  els.sceneLabel.textContent = `${condition.label} sky model`;
  els.dataSource.textContent = state.forecast === demoForecast ? "Demo forecast" : "Open-Meteo forecast";
  els.coordinates.textContent = `${Number(state.location.latitude).toFixed(2)}, ${Number(
    state.location.longitude,
  ).toFixed(2)}`;
  els.windPointer.style.transform = `rotate(${current.wind_direction_10m || 0}deg)`;
  els.cloudCore.style.opacity = Math.max(0.24, Number(current.cloud_cover || 0) / 100).toFixed(2);
  els.cloudCore.style.transform = `scale(${0.85 + Number(current.cloud_cover || 0) / 190})`;
  els.chartRange.textContent = `${formatTemp(getHourlySlice()[0]?.temperature ?? 0)}° now`;

  renderMetrics();
  renderHourlyStrip();
  renderDaily();
  drawHourlyChart();
  resizeSky();
}

function renderMetrics() {
  const current = state.forecast.current;
  const today = getDaily(0);
  const sunrise = today.sunrise ? formatApiHour(today.sunrise) : "--";
  const sunset = today.sunset ? formatApiHour(today.sunset) : "--";
  const metrics = [
    ["Humidity", `${Math.round(current.relative_humidity_2m)}%`, comfortHumidity(current.relative_humidity_2m)],
    ["Wind gusts", formatSpeed(current.wind_gusts_10m), windNote(current.wind_gusts_10m)],
    ["Pressure", `${Math.round(current.pressure_msl)} hPa`, pressureNote(current.pressure_msl)],
    ["Cloud cover", `${Math.round(current.cloud_cover)}%`, cloudNote(current.cloud_cover)],
    ["UV index", `${Math.round(today.uv)}`, uvNote(today.uv)],
    ["Sun", `${sunrise} / ${sunset}`, "Sunrise and sunset"],
  ];

  els.metricGrid.replaceChildren(
    ...metrics.map(([label, value, note]) => {
      const node = els.metricTemplate.content.firstElementChild.cloneNode(true);
      node.querySelector(".metric-label").textContent = label;
      node.querySelector(".metric-value").textContent = value;
      node.querySelector(".metric-note").textContent = note;
      return node;
    }),
  );
}

function renderHourlyStrip() {
  const items = getHourlySlice().filter((_, index) => index % 4 === 0).slice(0, 6);
  els.hourStrip.replaceChildren(
    ...items.map((item) => {
      const card = document.createElement("div");
      card.className = "hour-card";
      const condition = getCondition(item.code);
      card.innerHTML = `
        <span>${formatApiHour(item.time)}</span>
        <strong>${formatTemp(item.temperature)}°</strong>
        <span>${condition.label}</span>
      `;
      return card;
    }),
  );
}

function renderDaily() {
  const days = state.forecast.daily;
  const lows = days.temperature_2m_min;
  const highs = days.temperature_2m_max;
  const globalMin = Math.min(...lows);
  const globalMax = Math.max(...highs);

  els.dailyList.replaceChildren(
    ...days.time.map((time, index) => {
      const condition = getCondition(days.weather_code[index]);
      const min = lows[index];
      const max = highs[index];
      const range = Math.max(1, globalMax - globalMin);
      const start = ((min - globalMin) / range) * 100;
      const width = Math.max(12, ((max - min) / range) * 100);
      const row = document.createElement("div");
      row.className = "day-row";
      row.innerHTML = `
        <div>
          <div class="day-name">${formatDay(time, index)}</div>
          <div class="day-condition">${condition.label}</div>
        </div>
        <span class="weather-icon ${condition.kind}" aria-hidden="true"></span>
        <div class="temp-bar" aria-hidden="true"><span style="left:${start}%;width:${Math.min(
          width,
          100 - start,
        )}%"></span></div>
        <div class="day-temps">${formatTemp(max)}° / ${formatTemp(min)}°</div>
      `;
      return row;
    }),
  );
}

function drawHourlyChart() {
  if (!state.forecast) return;
  const canvas = els.hourlyChart;
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * scale));
  canvas.height = Math.max(1, Math.round(rect.height * scale));
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const items = getHourlySlice();
  if (!items.length) return;

  const pad = { top: 20, right: 18, bottom: 30, left: 38 };
  const width = rect.width - pad.left - pad.right;
  const height = rect.height - pad.top - pad.bottom;
  const values = items.map((item) => convertTemp(item.temperature));
  const min = Math.floor(Math.min(...values) - 2);
  const max = Math.ceil(Math.max(...values) + 2);

  ctx.strokeStyle = "rgba(29,36,48,0.1)";
  ctx.lineWidth = 1;
  ctx.fillStyle = "rgba(104,115,132,0.9)";
  ctx.font = "700 11px Inter, system-ui, sans-serif";

  for (let i = 0; i < 4; i += 1) {
    const y = pad.top + (height / 3) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + width, y);
    ctx.stroke();
  }

  const points = values.map((value, index) => {
    const x = pad.left + (width / (values.length - 1)) * index;
    const y = pad.top + height - ((value - min) / (max - min)) * height;
    return { x, y, value };
  });

  const gradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + height);
  gradient.addColorStop(0, "rgba(33,103,166,0.34)");
  gradient.addColorStop(1, "rgba(33,103,166,0)");

  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.lineTo(points[points.length - 1].x, pad.top + height);
  ctx.lineTo(points[0].x, pad.top + height);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.strokeStyle = "#16436f";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();

  points.filter((_, index) => index % 4 === 0).forEach((point, index) => {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#16436f";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#1d2430";
    ctx.textAlign = "center";
    ctx.fillText(`${Math.round(point.value)}°`, point.x, point.y - 12);
    ctx.fillStyle = "rgba(104,115,132,0.92)";
    ctx.fillText(formatApiHour(items[index * 4].time), point.x, rect.height - 8);
  });
}

function resizeSky() {
  const canvas = els.skyCanvas;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * scale);
  canvas.height = Math.round(window.innerHeight * scale);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (!state.animationFrame) animateSky();
}

function animateSky() {
  const canvas = els.skyCanvas;
  const ctx = canvas.getContext("2d");
  const particles = createSkyParticles();
  let frame = 0;

  function tick() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    frame += 1;
    ctx.clearRect(0, 0, width, height);

    const grad = ctx.createLinearGradient(0, 0, width, height);
    if (state.weatherKind === "storm" || state.weatherKind === "rain") {
      grad.addColorStop(0, "#b7c8d4");
      grad.addColorStop(0.52, "#d9e4e7");
      grad.addColorStop(1, "#f4ead9");
    } else if (state.weatherKind === "snow" || state.weatherKind === "fog") {
      grad.addColorStop(0, "#dfe9ed");
      grad.addColorStop(0.58, "#edf3f3");
      grad.addColorStop(1, "#f3eee3");
    } else {
      grad.addColorStop(0, "#b9e0ee");
      grad.addColorStop(0.6, "#e9f2ec");
      grad.addColorStop(1, "#f5e4c4");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawSun(ctx, width, height, frame);
    drawCloud(ctx, width * 0.68, height * 0.18, 1.15, 0.46);
    drawCloud(ctx, width * 0.2, height * 0.3, 0.9, 0.36);

    if (["rain", "storm", "snow", "fog"].includes(state.weatherKind)) {
      particles.forEach((particle) => {
        particle.y += state.weatherKind === "snow" ? particle.speed * 0.42 : particle.speed;
        particle.x += state.weatherKind === "snow" ? Math.sin((frame + particle.y) / 45) * 0.35 : -0.55;
        if (particle.y > height + 20) {
          particle.y = -20;
          particle.x = Math.random() * width;
        }
        ctx.globalAlpha = particle.alpha;
        ctx.strokeStyle = state.weatherKind === "snow" ? "#ffffff" : "#597b95";
        ctx.lineWidth = state.weatherKind === "snow" ? 2.4 : 1.4;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(
          particle.x + (state.weatherKind === "snow" ? 1 : -8),
          particle.y + (state.weatherKind === "snow" ? 1 : 18),
        );
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }

    state.animationFrame = requestAnimationFrame(tick);
  }

  cancelAnimationFrame(state.animationFrame);
  state.animationFrame = requestAnimationFrame(tick);
}

function drawSun(ctx, width, height, frame) {
  if (["rain", "storm", "fog"].includes(state.weatherKind)) return;
  const x = width * 0.14;
  const y = height * 0.14;
  const pulse = Math.sin(frame / 60) * 8;
  const glow = ctx.createRadialGradient(x, y, 20, x, y, 180 + pulse);
  glow.addColorStop(0, "rgba(255, 214, 93, 0.75)");
  glow.addColorStop(1, "rgba(255, 214, 93, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 190 + pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd65d";
  ctx.beginPath();
  ctx.arc(x, y, 46, 0, Math.PI * 2);
  ctx.fill();
}

function drawCloud(ctx, x, y, scale, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(0, 20, 86, 30, 0, 0, Math.PI * 2);
  ctx.ellipse(-42, 8, 38, 35, 0, 0, Math.PI * 2);
  ctx.ellipse(18, -4, 54, 44, 0, 0, Math.PI * 2);
  ctx.ellipse(62, 12, 38, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function createSkyParticles() {
  return Array.from({ length: 120 }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    speed: 3 + Math.random() * 7,
    alpha: 0.2 + Math.random() * 0.46,
  }));
}

function getHourlySlice() {
  const hourly = state.forecast.hourly;
  const now = new Date(state.forecast.current.time).getTime();
  const start = Math.max(
    0,
    hourly.time.findIndex((time) => new Date(time).getTime() >= now),
  );
  return hourly.time.slice(start, start + 24).map((time, index) => ({
    time,
    temperature: hourly.temperature_2m[start + index],
    humidity: hourly.relative_humidity_2m[start + index],
    precipitation: hourly.precipitation_probability[start + index],
    code: hourly.weather_code[start + index],
    wind: hourly.wind_speed_10m[start + index],
  }));
}

function getDaily(index) {
  const daily = state.forecast.daily;
  return {
    time: daily.time[index],
    max: daily.temperature_2m_max[index],
    min: daily.temperature_2m_min[index],
    precip: daily.precipitation_probability_max[index],
    uv: daily.uv_index_max[index],
    sunrise: daily.sunrise[index],
    sunset: daily.sunset[index],
  };
}

function getCondition(code) {
  const [label, kind] = weatherCodes.get(Number(code)) || ["Mixed", "cloud"];
  return { label, kind };
}

function normalizeLocation(location) {
  return {
    name: location.name || "Selected location",
    admin1: location.admin1 || "",
    country: location.country || "",
    latitude: Number(location.latitude),
    longitude: Number(location.longitude),
    timezone: location.timezone || "auto",
  };
}

function formatLocationName(location) {
  return [location.name, location.admin1 || location.country].filter(Boolean).join(", ");
}

function formatTemp(value) {
  return Math.round(convertTemp(value));
}

function convertTemp(value) {
  return state.unit === "f" ? Number(value) * (9 / 5) + 32 : Number(value);
}

function formatSpeed(value) {
  const speed = state.unit === "f" ? Number(value) * 0.621371 : Number(value);
  return `${Math.round(speed)} ${state.unit === "f" ? "mph" : "km/h"}`;
}

function formatTime(date, timezone, compact) {
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: compact ? undefined : "2-digit",
    weekday: compact ? undefined : "short",
    month: compact ? undefined : "short",
    day: compact ? undefined : "numeric",
    timeZone: timezone && timezone !== "auto" ? timezone : undefined,
  }).format(date);
}

function formatApiDateTime(value) {
  const date = parseApiLocalDate(value);
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatApiHour(value) {
  const date = parseApiLocalDate(value);
  return new Intl.DateTimeFormat("en", { hour: "numeric" }).format(date);
}

function parseApiLocalDate(value) {
  const [datePart, timePart = "00:00"] = String(value).split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  return new Date(year, month - 1, day, hour || 0, minute || 0);
}

function formatDay(dateString, index) {
  if (index === 0) return "Today";
  if (index === 1) return "Tomorrow";
  return new Intl.DateTimeFormat("en", { weekday: "long" }).format(new Date(`${dateString}T12:00:00`));
}

function syncUnitButtons() {
  els.unitButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.unit === state.unit);
  });
}

function setStatus(message) {
  els.status.textContent = message;
}

function getSavedLocations() {
  try {
    return JSON.parse(localStorage.getItem("atmos-locations") || "[]");
  } catch {
    return [];
  }
}

function saveLocation(location) {
  if (location.name === "Current location") return;
  const existing = getSavedLocations().filter(
    (item) => Math.abs(item.latitude - location.latitude) > 0.01 || Math.abs(item.longitude - location.longitude) > 0.01,
  );
  const next = [location, ...existing].slice(0, 4);
  localStorage.setItem("atmos-locations", JSON.stringify(next));
}

function renderSavedLocations() {
  const saved = getSavedLocations();
  els.savedLocations.replaceChildren(
    ...saved.map((location) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = location.name;
      button.addEventListener("click", () => loadWeather(location));
      return button;
    }),
  );
}

function comfortHumidity(value) {
  if (value < 35) return "Dry air";
  if (value <= 65) return "Comfortable";
  return "Humid";
}

function windNote(value) {
  if (value < 20) return "Light breeze";
  if (value < 39) return "Breezy";
  return "Strong gusts";
}

function pressureNote(value) {
  if (value < 1004) return "Low pressure";
  if (value > 1022) return "High pressure";
  return "Stable";
}

function cloudNote(value) {
  if (value < 25) return "Open sky";
  if (value < 70) return "Broken clouds";
  return "Mostly covered";
}

function uvNote(value) {
  if (value < 3) return "Low exposure";
  if (value < 6) return "Moderate";
  if (value < 8) return "High";
  return "Very high";
}

function makeDemoHourly() {
  const now = new Date();
  const time = [];
  const temperature = [];
  const humidity = [];
  const rain = [];
  const code = [];
  const wind = [];

  for (let i = 0; i < 48; i += 1) {
    const date = new Date(now.getTime() + i * 60 * 60 * 1000);
    time.push(date.toISOString());
    temperature.push(23 + Math.sin(i / 4) * 4 + Math.cos(i / 8) * 2);
    humidity.push(55 + Math.sin(i / 5) * 12);
    rain.push(Math.max(0, Math.round(20 + Math.sin(i / 3) * 22)));
    code.push(i % 9 > 6 ? 61 : i % 5 > 2 ? 2 : 1);
    wind.push(10 + Math.sin(i / 6) * 7);
  }

  return {
    time,
    temperature_2m: temperature,
    relative_humidity_2m: humidity,
    precipitation_probability: rain,
    weather_code: code,
    wind_speed_10m: wind,
  };
}

function makeDemoDaily() {
  const now = new Date();
  const time = [];
  const max = [];
  const min = [];
  const sunrise = [];
  const sunset = [];
  const uv = [];
  const rain = [];
  const wind = [];
  const code = [2, 1, 61, 3, 0, 2, 80];

  for (let i = 0; i < 7; i += 1) {
    const date = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
    const day = date.toISOString().slice(0, 10);
    time.push(day);
    max.push(25 + Math.sin(i / 2) * 4);
    min.push(17 + Math.cos(i / 3) * 3);
    sunrise.push(`${day}T06:0${i % 4}:00`);
    sunset.push(`${day}T19:2${i % 6}:00`);
    uv.push(4 + (i % 4));
    rain.push(18 + i * 7);
    wind.push(16 + i * 2);
  }

  return {
    time,
    weather_code: code,
    temperature_2m_max: max,
    temperature_2m_min: min,
    sunrise,
    sunset,
    uv_index_max: uv,
    precipitation_probability_max: rain,
    wind_speed_10m_max: wind,
  };
}
