# Mapas para importar

No GloboLivre, abra **Adicionar → Mapa da web**, cole o endereço e preencha os outros campos. Links testados em 26/12/2026, salvo quando a seção diz outra data. Cada serviço tem os próprios termos, que podem mudar.

Há dois jeitos de importar um mapa. Um é um endereço com `{z}`, `{x}` e `{y}`, como os das seções abaixo. O outro é o endereço de um serviço WMS, comum em prefeituras e órgãos públicos: o programa lista os mapas do serviço para você escolher. A ajuda do programa, na seção **Mapas**, explica o passo a passo.

## Mundo inteiro: Sentinel-2 sem nuvens (EOX)

Cerca de 10 m por pixel: dá para ver bairros, avenidas, plantações e represas, mas não casas.

| Campo | Valor |
|---|---|
| Endereço | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg` |
| Nome | `Sentinel-2 2025` |
| Autor ou fonte | `EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2025)` |
| Nível máximo de detalhe | `15` |

Troque `2025` por `2024` no endereço e na fonte para ver o ano anterior.

O mesmo mapa também pode ser achado pelo catálogo: em **Adicionar mapa > Catálogo na internet**, busque `sentinel`. A licença depende da versão do mapa, então confira a que aparece no detalhe antes de usar.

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

## Cidade de São Paulo: foto aérea de 2020 (GeoSampa)

Foto aérea da cidade, pelo serviço WMS da Prefeitura de São Paulo. Testado em 27/12/2026.

| Campo | Valor |
|---|---|
| Tipo | Serviço WMS |
| Endereço | `https://raster.geosampa.prefeitura.sp.gov.br/geoserver/ows` |
| Mapa do serviço | `ORTO_RGB_2020` |
| Autor ou fonte | `Prefeitura de São Paulo, GeoSampa, ortofoto 2020` |

Resolução de cerca de 10 cm por pixel, segundo a Prefeitura. Cobre só a região do município de São Paulo.

Ao adicionar, o programa pode preencher o nome com `ORTO_RGB_2020` e a fonte com o texto que o serviço informa, como `Prodam`. Troque a fonte pelo valor da tabela acima.

**Termos:** o serviço declara não ter taxas nem restrições de acesso. Não encontramos a licença das fotos, por isso o mapa não vem de fábrica no programa. Confira os termos antes de usar.

**Como adicionar:** em **Adicionar mapa**, cole o endereço do serviço e clique em **Ver mapas do serviço**. Escolha o mapa `ORTO_RGB_2020`, confira o nome e a fonte e clique em **Adicionar**.

## Mundo inteiro: Mapbox Satellite (com cadastro)

Imagem de satélite de todo o mundo, com resolução de cerca de 50 cm segundo a [página de referência da Mapbox](https://docs.mapbox.com/data/tilesets/reference/mapbox-satellite/). Precisa de uma conta e de um token pessoal.

| Campo | Valor |
|---|---|
| Endereço | `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}.jpg?access_token=SEU_TOKEN` |
| Nome | `Mapbox Satellite` |
| Autor ou fonte | `© Mapbox © Maxar` |
| Nível máximo de detalhe | `18` |

Troque `SEU_TOKEN` pelo seu token. Ele fica no endereço, e o programa guarda o endereço inteiro no arquivo do projeto. Por isso, quem receber o arquivo também poderá usar o seu token. Antes de enviar um projeto para outra pessoa, confira se o token está nele.

**Não testado no programa.** Este endereço ainda não foi usado no GloboLivre.

**Termos:** uso sujeito aos termos da Mapbox, com cota gratuita e cobrança acima dela. Veja os [preços da Mapbox](https://www.mapbox.com/pricing). Por ter cadastro, ele não está no catálogo do programa.
