"""Refresh the file://-compatible JS mirror after editing weather_surfaces.geojson."""
from pathlib import Path
import json

root = Path(__file__).resolve().parent
source = root / 'weather_surfaces.geojson'
data = json.loads(source.read_text(encoding='utf-8'))
if data.get('type') != 'FeatureCollection':
    raise ValueError('Expected a GeoJSON FeatureCollection')
for feature in data['features']:
    if feature['properties'].get('biome') not in [1, 2, 3, 4, 5]:
        raise ValueError('Biome must be 1 (grass), 2 (forest), 3 (arid), 4 (tundra), or 5 (rock)')
    if feature['geometry']['type'] not in ['Polygon', 'MultiPolygon']:
        raise ValueError('Weather surfaces must be polygons in map-source coordinates')
target = root / 'app/weather-surface-data.js'
target.write_text('/* Provisional weather surface overrides; political colors are never used. */\n'
                  + 'window.WeatherSurfaceData='
                  + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
print('Updated app/weather-surface-data.js')
