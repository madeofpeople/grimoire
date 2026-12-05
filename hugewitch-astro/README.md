# Hugewitch Astro

An Astro front end for the Starluck Epoch API. It uses a local copy of GeoNames
cities with a population of at least 1,000 (plus some smaller administrative
centres); not every place is included.

## Setup

Requires Node.js 22.23.4 or newer and a running Starluck Epoch API.

```sh
npm install
mkdir -p data
curl -fL https://download.geonames.org/export/dump/cities1000.zip -o data/cities1000.zip
unzip -o data/cities1000.zip cities1000.txt -d data
rm data/cities1000.zip
curl -fL https://download.geonames.org/export/dump/admin1CodesASCII.txt -o data/admin1CodesASCII.txt
curl -fL https://download.geonames.org/export/dump/countryInfo.txt -o data/countryInfo.txt
npm run dev
```

Open http://localhost:4321. By default the app calls the API at
`http://127.0.0.1:8000/api/v1`. To change that, set `STARLUCK_API_URL` in the
environment. If API key authentication is enabled, set
`STARLUCK_API_KEY` there too. These values are used only on the server.

For production, run `npm run build` and `node ./dist/server/entry.mjs` with the
same environment variables and the three GeoNames files in `data/` available from the working
directory.

City data: [GeoNames](https://www.geonames.org/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
