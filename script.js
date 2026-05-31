const apiKey = "d1d2c7e25d4720c0cc479fc65a7d122f"; // put your API key here

function showError(message) {
  const condEl = document.getElementById("condition");
  const forecastList = document.getElementById("forecast-list");
  const hourlyWrapper = document.getElementById("hourly");
  if (condEl) condEl.textContent = message;
  if (forecastList) forecastList.innerHTML = "";
  if (hourlyWrapper) hourlyWrapper.innerHTML = "";
}

function setLastUpdated(timestamp) {
  const el = document.getElementById("lastUpdated");
  if (!el) return;
  if (!timestamp) {
    el.textContent = "";
    return;
  }
  el.textContent = `Updated ${formatRelativeTime(timestamp)}`;
}

function formatRelativeTime(ts) {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  return new Date(ts).toLocaleString();
}

function formatCityTime(timestamp, timezoneOffsetSeconds) {
  // OpenWeatherMap returns sunrise/sunset in UTC.
  // Shift by the city's timezone offset so that formatting as UTC
  // gives the correct local time for that city.
  const adjusted = (timestamp + timezoneOffsetSeconds) * 1000;
  return new Date(adjusted).toLocaleTimeString("en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

async function backgroundRefreshFromCache() {
  try {
    const raw = localStorage.getItem("weatherCache");
    if (!raw) return;
    const cache = JSON.parse(raw);
    if (!cache || !cache.city) return;

    const el = document.getElementById("lastUpdated");
    if (el) el.textContent = "Refreshing...";

    const city = cache.city;
    // fetch fresh data silently
    const currentRes = await fetch(
      `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=${cache.units || "metric"}`,
    );
    const currentData = await currentRes.json();
    if (Number(currentData.cod) !== 200) {
      console.warn("Background refresh current failed", currentData);
      setLastUpdated(cache.fetchedAt);
      return;
    }

    const forecastRes = await fetch(
      `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(city)}&appid=${apiKey}&units=${cache.units || "metric"}`,
    );
    const forecastData = await forecastRes.json();
    if (Number(forecastData.cod) !== 200) {
      console.warn("Background refresh forecast failed", forecastData);
      setLastUpdated(cache.fetchedAt);
      return;
    }

    // update UI and cache
    displayCurrent(currentData);
    displayHourly(forecastData);
    displayForecast(forecastData);

    const newCache = {
      city: city,
      units: cache.units || "metric",
      fetchedAt: Date.now(),
      current: currentData,
      forecast: forecastData,
    };
    localStorage.setItem("weatherCache", JSON.stringify(newCache));
    setLastUpdated(newCache.fetchedAt);
  } catch (err) {
    console.error("Background refresh error", err);
  }
}

// on load, render cached data immediately then refresh in background
window.addEventListener("load", () => {
  try {
    const raw = localStorage.getItem("weatherCache");
    if (!raw) return;
    const cache = JSON.parse(raw);
    if (!cache) return;
    if (cache.current) displayCurrent(cache.current);
    if (cache.forecast) {
      displayHourly(cache.forecast);
      displayForecast(cache.forecast);
    }
    setLastUpdated(cache.fetchedAt);
    // set the input to cached city for convenience
    const input = document.getElementById("cityInput");
    if (input && cache.city) input.value = cache.city;

    // background refresh
    backgroundRefreshFromCache();
  } catch (e) {
    console.warn("Failed to load cache", e);
  }
});

// live datetime in header (updates every minute)
function updateClock() {
  const now = new Date();
  const opts = {
    weekday: "long",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  const el = document.getElementById("datetime");
  if (el) el.textContent = now.toLocaleString("en-US", opts).replace(",", " ·");
}
updateClock();
setInterval(updateClock, 60_000);

async function getWeather() {
  const city = document.getElementById("cityInput").value;

  if (!city) {
    showError("Enter a city name");
    return;
  }

  const condEl = document.getElementById("condition");
  const forecastList = document.getElementById("forecast-list");
  const hourlyWrapper = document.getElementById("hourly");
  if (condEl) condEl.textContent = "Loading...";
  if (forecastList) forecastList.innerHTML = "";
  if (hourlyWrapper) hourlyWrapper.innerHTML = "";

  try {
    // current weather
    const currentRes = await fetch(
      `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`,
    );
    const currentData = await currentRes.json();
    console.log("currentRes status", currentRes.status, currentData);

    if (Number(currentData.cod) !== 200) {
      // API sometimes returns cod as a string - coerce and show the real message
      showError(currentData.message || "City not found");
      return;
    }

    displayCurrent(currentData);

    // forecast
    const forecastRes = await fetch(
      `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`,
    );
    const forecastData = await forecastRes.json();
    console.log("forecastRes status", forecastRes.status, forecastData);

    if (Number(forecastData.cod) !== 200) {
      showError(forecastData.message || "Forecast not available");
      return;
    }

    displayHourly(forecastData);
    displayForecast(forecastData);

    // cache successful result
    try {
      const cache = {
        city: city,
        units: "metric",
        fetchedAt: Date.now(),
        current: currentData,
        forecast: forecastData,
      };
      localStorage.setItem("weatherCache", JSON.stringify(cache));
      setLastUpdated(cache.fetchedAt);
    } catch (e) {
      console.warn("Could not save cache", e);
    }
  } catch (error) {
    console.error(error);
    showError("Something went wrong: " + (error.message || error));
  }
}

function displayCurrent(data) {
  // populate hero fields
  const cityEl = document.getElementById("city");
  const tempEl = document.getElementById("temp");
  const condEl = document.getElementById("condition");
  const subEl = document.getElementById("sub");

  if (cityEl)
    cityEl.textContent = `${data.name}${data.sys && data.sys.country ? ", " + data.sys.country : ""}`;
  if (tempEl) tempEl.textContent = Math.round(data.main.temp);
  if (condEl)
    condEl.textContent = data.weather[0].description || data.weather[0].main;

  const feels =
    data.main && data.main.feels_like
      ? `Feels like ${Math.round(data.main.feels_like)}°`
      : "";
  const highLow =
    data.main && (data.main.temp_max || data.main.temp_min)
      ? `H: ${Math.round(data.main.temp_max)}° L: ${Math.round(data.main.temp_min)}°`
      : "";
  if (subEl) subEl.textContent = [feels, highLow].filter(Boolean).join(" • ");

  // tiles
  const windEl = document.getElementById("wind");
  const windDirEl = document.getElementById("wind-dir");
  const humidityEl = document.getElementById("humidity");
  const visibilityEl = document.getElementById("visibility");
  const pressureEl = document.getElementById("pressure");
  const sunriseEl = document.getElementById("sunrise");
  const sunsetEl = document.getElementById("sunset");

  if (windEl && data.wind && data.wind.speed != null)
    windEl.textContent = `${Math.round(data.wind.speed)} m/s`;
  if (windDirEl && data.wind && data.wind.deg != null) {
    const deg = data.wind.deg;
    const dirs = [
      "N",
      "NNE",
      "NE",
      "ENE",
      "E",
      "ESE",
      "SE",
      "SSE",
      "S",
      "SSW",
      "SW",
      "WSW",
      "W",
      "WNW",
      "NW",
      "NNW",
    ];
    windDirEl.textContent = dirs[Math.round(deg / 22.5) % 16];
  }
  if (humidityEl && data.main && data.main.humidity != null)
    humidityEl.textContent = `${data.main.humidity}%`;
  if (visibilityEl && data.visibility != null)
    visibilityEl.textContent = `${Math.round(data.visibility / 1609)} mi`;
  if (pressureEl && data.main && data.main.pressure != null)
    pressureEl.textContent = `${data.main.pressure}`;
  if (sunriseEl && data.sys && data.sys.sunrise)
    sunriseEl.textContent = formatCityTime(
      data.sys.sunrise,
      data.timezone || 0,
    );
  if (sunsetEl && data.sys && data.sys.sunset)
    sunsetEl.textContent = formatCityTime(
      data.sys.sunset,
      data.timezone || 0,
    );
}

// Map weather conditions to custom PNG images
function getWeatherImage(condition, dateStr) {
  const hour = new Date(dateStr).getHours();
  const isNight = hour < 6 || hour >= 18; // 6 AM to 6 PM is day, otherwise night

  const imageMap = {
    Clear: isNight ? "night.png" : "clearsky.png",
    Clouds: isNight ? "Partly Cloudy Night.png" : "Partly Cloudy.png",
    Rain: "rain.png",
    Drizzle: "rain.png",
    Thunderstorm: "rain.png",
    Snow: "rain.png",
    Mist: "Partly Cloudy.png",
    Fog: "Partly Cloudy.png",
  };

  return imageMap[condition] || "Partly Cloudy.png";
}

function displayForecast(data) {
  const list = document.getElementById("forecast-list");
  if (!list) return;
  list.innerHTML = "";

  if (!data.list || !Array.isArray(data.list)) {
    // nothing to show
    return;
  }

  const daily = data.list.filter(
    (item) => item.dt_txt && item.dt_txt.includes("12:00:00"),
  );

  daily.slice(0, 5).forEach((day) => {
    const li = document.createElement("li");
    const dayName = new Date(day.dt_txt).toLocaleDateString([], {
      weekday: "short",
    });
    const date = new Date(day.dt_txt).toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
    const cond = day.weather[0].main;
    const iconImg = getWeatherImage(cond, day.dt_txt);
    li.innerHTML = `
			<div class="day-block">
				<div class="day-name">${dayName}</div>
				<div class="day-date">${date}</div>
			</div>
			<div class="day-cond"><img src="images/${iconImg}" alt="${day.weather[0].description}" class="day-icon" /><span>${day.weather[0].description}</span></div>
			<div class="day-temps"><span class="high">${Math.round(day.main.temp)}°</span></div>
		`;
    list.appendChild(li);
  });
}

function displayHourly(data) {
  const hourlyWrapper = document.getElementById("hourly");
  if (!hourlyWrapper) return;
  hourlyWrapper.innerHTML = "";

  if (!data.list || !Array.isArray(data.list) || data.list.length === 0) return;

  // Generate hourly forecasts by interpolating between the API's 3-hour data points
  const now = Date.now();
  const currentHour = new Date(now);
  currentHour.setMinutes(0, 0, 0);

  const hours = [];
  // Show next 7 hours at 1-hour intervals
  for (let i = 0; i < 7; i++) {
    const hourTime = new Date(currentHour.getTime() + i * 3600 * 1000);
    const hourTimestamp = Math.floor(hourTime.getTime() / 1000);

    let before = null;
    let after = null;

    for (let j = 0; j < data.list.length; j++) {
      const item = data.list[j];
      if (item.dt <= hourTimestamp) {
        before = item;
      }
      if (item.dt >= hourTimestamp && !after) {
        after = item;
        break;
      }
    }

    if (!before && !after) continue;

    let temp, iconCode, description;

    if (!before) {
      const point = after;
      temp = point.main.temp;
      iconCode = point.weather[0].icon;
      description = point.weather[0].description;
    } else if (!after || before.dt === hourTimestamp) {
      const point = before;
      temp = point.main.temp;
      iconCode = point.weather[0].icon;
      description = point.weather[0].description;
    } else {
      const ratio = (hourTimestamp - before.dt) / (after.dt - before.dt);
      temp = before.main.temp + (after.main.temp - before.main.temp) * ratio;
      iconCode = ratio < 0.5 ? before.weather[0].icon : after.weather[0].icon;
      description =
        ratio < 0.5
          ? before.weather[0].description
          : after.weather[0].description;
    }

    hours.push({
      time: hourTime,
      temp: Math.round(temp),
      iconCode: iconCode,
      description: description,
    });
  }

  if (hours.length === 0) return;

  const strip = document.createElement("div");
  strip.className = "hourly-strip";

hours.forEach((item) => {
    const div = document.createElement("div");
    div.className = "hourly-card";

    const timeStr = item.time.toLocaleTimeString([], { hour: "numeric" });
    
    // Convert OpenWeatherMap icon code to weather condition
    // Icons: 01x=clear, 02x/few clouds, 03x/scattered, 04x/broken, 09x/shower, 10x/rain, 11x/thunderstorm, 13x/snow, 50x/mist
    let condition = "Clouds";
    if (item.iconCode) {
      const codePrefix = item.iconCode.substring(0, 2);
      if (codePrefix === "01") condition = "Clear";
      else if (codePrefix === "02" || codePrefix === "03" || codePrefix === "04") condition = "Clouds";
      else if (codePrefix === "09" || codePrefix === "10") condition = "Rain";
      else if (codePrefix === "11") condition = "Rain";
      else if (codePrefix === "13") condition = "Rain";
      else if (codePrefix === "50") condition = "Mist";
    }
    
    // Get custom image based on condition and time
    const iconImg = getWeatherImage(condition, item.time.toISOString());

    div.innerHTML = `
			<div class="time">${timeStr}</div>
			<img src="images/${iconImg}" alt="${item.description || ""}" />
			<div class="htemp">${item.temp}°</div>
		`;

    strip.appendChild(div);
  });

  hourlyWrapper.appendChild(strip);
}

// allow Enter key to trigger search
const cityInputEl = document.getElementById("cityInput");
if (cityInputEl) {
  cityInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") getWeather();
  });
}

// ---------- Stars generation ----------
try {
  const starsEl = document.getElementById("stars");
  if (starsEl) {
    for (let i = 0; i < 80; i++) {
      const s = document.createElement("div");
      s.className = "star";
      const size = Math.random() * 2 + 1;
      s.style.cssText = `top:${Math.random() * 100}%;left:${Math.random() * 100}%;width:${size}px;height:${size}px;opacity:${Math.random() * 0.7 + 0.3};animation-delay:${Math.random() * 4}s;`;
      starsEl.appendChild(s);
    }
  }
} catch (e) {
  console.warn("stars failed", e);
}
