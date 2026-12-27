# Mapas de satélite para importar

No GloboLivre, abra **Adicionar → Mapa da web**, cole o endereço e preencha os outros campos. Links testados em
26/12/2026. Cada serviço tem os próprios termos, que podem mudar.

## Mundo inteiro: Sentinel-2 sem nuvens (EOX)

Cerca de 10 m por pixel: dá para ver bairros, avenidas, plantações e represas, mas não casas.

| Campo | Valor |
|---|---|
| Endereço | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg` |
| Nome | `Sentinel-2 2025` |
| Autor ou fonte | `EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2025)` |
| Nível máximo de detalhe | `15` |

Troque `2025` por `2024` no endereço e na fonte para ver o ano anterior.

**Termos:** gratuito para uso pessoal e não comercial, com a atribuição visível (CC BY-NC-SA 4.0). Uso comercial exige
[licença da EOX](https://cloudless.eox.at/documentation/license). Por isso ele não vem de fábrica no programa.

## Estados Unidos: USGS

Mostra casas e ruas, mas só nos Estados Unidos.

| Campo | Valor |
|---|---|
| Endereço | `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}` |
| Nome | `Imagens aéreas USGS` |
| Autor ou fonte | `Map services and data available from U.S. Geological Survey, National Geospatial Program` |
| Nível máximo de detalhe | `16` |

**Termos:** [domínio público](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map),
com pedido de atribuição.
