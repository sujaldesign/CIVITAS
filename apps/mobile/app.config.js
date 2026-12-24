const config = require("./app.json");
const mapsKey = process.env.GOOGLE_MAPS_API_KEY;

if (mapsKey) {
  config.expo.android = {
    ...config.expo.android,
    config: {
      ...(config.expo.android?.config || {}),
      googleMaps: { apiKey: mapsKey }
    }
  };
}

module.exports = config;
