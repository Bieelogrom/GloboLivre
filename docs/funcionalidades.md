# GloboLivre: funcionalidades

Rascunho de 2026-12-26. As prioridades são **propostas**, ainda não decisões. O andamento está no [README](../README.md#estado-do-projeto).

- **P0**: prioridade máxima, vem antes de tudo
- **P1**: primeira versão utilizável
- **P2**: recursos de uso comum
- **P3**: avançado ou de nicho
- **Fora**: sugiro não fazer

## 0. Janela e tela inicial

| # | Funcionalidade | Prioridade |
|---|---|---|
| 0.1 | Programa de computador com janela própria no sistema, sem depender do navegador | P0 |
| 0.2 | Tela inicial de projetos ao abrir o programa | P0 |
| 0.3 | Criar projeto com configurações: nome, mapa base, relevo, local inicial, unidades e formato de coordenadas | P0 |
| 0.4 | Abrir projeto salvo em arquivo e lista de projetos recentes | P0 |
| 0.8 | Configurações do programa, abertas pela tela inicial | P0 |
| 0.9 | Modo escuro: claro, escuro ou igual ao sistema | P0 |
| 0.10 | Procurar e baixar atualizações pelo repositório Git | P0 |
| 0.11 | Frase aleatória na tela inicial, vinda do Wikiquote | P0 |
| 0.5 | Alterar as configurações do projeto depois de criado | P1 |
| 0.6 | Miniatura da última vista nos projetos recentes | P2 |
| 0.7 | Modelos de projeto prontos | P2 |

Um projeto guarda os mapas importados, os lugares, a posição da câmera e as configurações. A tela terá desenho próprio.

## 1. Globo e renderização

| # | Funcionalidade | Prioridade |
|---|---|---|
| 1.1 | Globo 3D com imagens de satélite em níveis de detalhe | P1 |
| 1.2 | Relevo 3D | P1 |
| 1.3 | Exagero vertical do relevo | P2 |
| 1.4 | Atmosfera | P2 |
| 1.5 | Luz do sol conforme data e hora | P2 |
| 1.6 | Prédios 3D de uma fonte mundial (importados estão em 5.24) | P2 |
| 1.7 | Superfície da água | P3 |
| 1.8 | Malha 3D fotorrealista de cidades | P3 |
| 1.9 | Árvores 3D | P3 |
| 1.10 | Céu: estrelas e constelações | P3 |
| 1.11 | Lua e Marte | P3 |
| 1.12 | Fundo do oceano (batimetria) | P3 |

## 2. Navegação

| # | Funcionalidade | Prioridade |
|---|---|---|
| 2.1 | Arrastar, zoom, girar e inclinar com mouse e teclado (feito: mouse e teclado, com setas, Shift com setas, + e −) | P1 |
| 2.2 | Voo animado até um lugar | P1 |
| 2.3 | Controles na tela (bússola, zoom e visão padrão) | P1 |
| 2.4 | Barra de status: coordenadas, elevação, altitude da câmera | P1 |
| 2.5 | Grade de latitude e longitude | P2 |
| 2.6 | Minimapa e legenda de escala | P2 |
| 2.7 | Visão ao nível do solo | P2 |
| 2.8 | Toque na tela | P2 |
| 2.9 | Joystick, controles Xbox/PlayStation e mouse 3D | P3 |
| 2.10 | Imagens panorâmicas de rua | P3 |

## 3. Busca

| # | Funcionalidade | Prioridade |
|---|---|---|
| 3.1 | Buscar endereço ou lugar | P1 |
| 3.2 | Ir para coordenadas digitadas | P1 |
| 3.3 | Histórico de busca | P2 |
| 3.4 | Rotas entre dois pontos | P2 |

## 4. Meus lugares e desenho

| # | Funcionalidade | Prioridade |
|---|---|---|
| 4.1 | Marcadores com nome, ícone, cor e descrição (ícone feito, com 12 opções; ainda não vai para KML e KMZ) | P1 |
| 4.2 | Caminhos e polígonos | P1 |
| 4.3 | Pastas, com mostrar/ocultar e arrastar para organizar | P1 |
| 4.4 | Salvamento automático dos lugares | P1 |
| 4.5 | Balões com HTML ao clicar | P2 |
| 4.6 | Sobreposição de imagem no terreno | P2 |
| 4.7 | Modelos 3D (COLLADA) | P3 |
| 4.8 | Sobreposição de foto | P3 |

## 5. Arquivos e formatos

| # | Funcionalidade | Prioridade |
|---|---|---|
| 5.1 | Abrir e salvar KML e KMZ | P1 |
| 5.2 | Adicionar KML e KMZ por endereço HTTP/HTTPS, importando uma cópia editável | P1 |
| 5.11 | Manter um KML/KMZ ligado ao endereço, com botão "Atualizar" e intervalo opcional | P1 |
| 5.12 | Seguir links de rede dentro do KML, com limite de quantidade | P1 |
| 5.5 | GPX | P2 |
| 5.6 | CSV e TXT com coordenadas | P2 |
| 5.8 | Camadas WMS e WMTS (WMS feito; WMTS ainda não) | P2 |
| 5.9 | DGN | P3 |

### Requisitos funcionais: formatos obrigatórios

O programa **deve** abrir e exibir no globo todos os formatos abaixo, usados na entrega de dados geográficos
profissionais.

| # | O programa deve abrir | Tipo | Prioridade |
|---|---|---|---|
| 5.3 | GeoJSON | Vetor | P1 |
| 5.4 | Shapefile (`.shp` com `.dbf`, `.shx` e `.prj`, solto ou em `.zip`) | Vetor | P1 |
| 5.13 | GeoPackage (`.gpkg`) | Vetor | P1 |
| 5.14 | MapInfo (`.tab` e `.mif`/`.mid`) | Vetor | P1 |
| 5.7 | GeoTIFF: imagem, elevação em 32 bits e classes | Raster | P1 |
| 5.15 | PNG georreferenciado (com `.pgw`), ou posicionado à mão | Raster | P1 |
| 5.16 | Grade raster de planejamento de rádio (binário com arquivo de índice) | Raster | P1 |
| 5.10 | 3D Tiles, por arquivo local ou endereço HTTP | 3D | P1 |
| 5.17 | glTF binário (`.glb`) | 3D | P1 |
| 5.18 | OBJ, com materiais e texturas | 3D | P1 |
| 5.19 | USD (`.usd`, `.usdc`, `.usdz`) | 3D | P1 |

KML também é obrigatório e está no item 5.1.

O programa **deve** também:

| # | Requisito | Prioridade |
|---|---|---|
| 5.20 | Ler o sistema de coordenadas do arquivo e converter, incluindo UTM por código EPSG; se faltar, perguntar | P1 |
| 5.21 | Pedir a posição, a rotação e a escala de modelos 3D que não trazem coordenadas | P1 |
| 5.22 | Usar elevação importada (terreno e superfície) como relevo do globo | P1 |
| 5.23 | Mostrar uso do solo com cor e legenda por classe | P1 |
| 5.24 | Erguer prédios a partir do contorno e do atributo de altura | P1 |
| 5.25 | Mostrar vias, muros e árvores, com altura quando houver | P1 |
| 5.26 | Mostrar rasters de densidade, como população, com escala de cores | P1 |
| 5.27 | Consultar os atributos de um elemento ao clicar | P1 |
| 5.28 | Abrir arquivos grandes sem travar a janela, com progresso e opção de cancelar | P1 |
| 5.29 | Dizer com clareza o que não pôde ser lido em um arquivo | P1 |

**Andamento:** já funcionam KML e KMZ (5.1, 5.2, 5.11 e 5.12), GeoJSON (5.3), Shapefile (5.4), GeoPackage (5.13), MapInfo em
MIF/MID (5.14), a conversão de coordenadas (5.20), os prédios pela altura (5.24) e as pastas (4.3), com atributos ao clicar (5.27) e
aviso do que não foi lido (5.29).

- Do KML ainda não aparecem imagens sobrepostas, modelos 3D, passeios, ícones próprios e alturas acima do chão.
- O `.tab` do MapInfo ainda não é lido: exporte em MIF/MID ou GeoPackage.
- Coordenadas em SAD69 e Córrego Alegre têm precisão de cerca de 5 m, a declarada pelos parâmetros oficiais.
- Cada importação lê até 10 mil lugares, em arquivos de até 100 MB.

Um formato só conta como pronto depois de testado com um arquivo real, conferindo posição, atributos e cores.

**Em andamento nesta etapa, ainda não prontos:** Shapefile, GeoPackage, MapInfo, conversão de coordenadas e prédios pela altura (testes com arquivo real pendentes).

**Prontos nesta etapa:** menu do botão direito no globo, tamanho da fonte, atalhos configuráveis, marcar e desmarcar lugares, abrir e fechar pastas, documentação no menu Ajuda e pela tecla F1, bloco Novidades na tela inicial, e formatos de coordenadas e endereços configuráveis.

## 6. Medição e análise

| # | Funcionalidade | Prioridade |
|---|---|---|
| 6.1 | Medir linha e caminho | P1 |
| 6.2 | Medir polígono: perímetro e área | P1 |
| 6.3 | Medir círculo | P2 |
| 6.4 | Medir caminho e polígono em 3D (alturas de prédios) | P3 |
| 6.5 | Perfil de elevação | P2 |
| 6.6 | Área visível a partir de um ponto (viewshed) | P3 |
| 6.7 | Escolha de unidades | P1 |
| 6.8 | Formatos de coordenada: decimal, graus/minutos/segundos, UTM, MGRS | P2 |

## 7. Dados em lote

| # | Funcionalidade | Prioridade |
|---|---|---|
| 7.1 | Tabela de atributos dos lugares | P2 |
| 7.2 | Modelos de estilo (cor, ícone e altura por atributo) | P3 |
| 7.3 | Geocodificar uma lista de endereços | P3 |
| 7.4 | Dividir dados grandes em níveis (regionate, super overlay) | P3 |

## 8. Tempo

| # | Funcionalidade | Prioridade |
|---|---|---|
| 8.1 | Controle de tempo para dados com data | P2 |
| 8.2 | Imagens históricas | P2 |
| 8.3 | Comparar duas datas lado a lado | P3 |

## 9. Passeios, vídeo e impressão

| # | Funcionalidade | Prioridade |
|---|---|---|
| 9.1 | Salvar a vista como imagem | P1 |
| 9.2 | Imagem em alta resolução com título, legenda, escala e bússola | P2 |
| 9.3 | Imprimir e exportar PDF | P2 |
| 9.4 | Gravar e reproduzir passeios | P2 |
| 9.5 | Exportar vídeo de um passeio | P3 |

## 10. GPS

| # | Funcionalidade | Prioridade |
|---|---|---|
| 10.1 | Importar trilhas e reproduzi-las no tempo | P2 |
| 10.2 | Posição ao vivo por NMEA | P3 |
| 10.3 | Ler aparelhos Garmin e Magellan | P3 |

## 11. Extras

| # | Funcionalidade | Prioridade |
|---|---|---|
| 11.1 | Simulador de voo | P3 |
| 11.2 | Várias telas sincronizadas (ViewSync) | P3 |
| 11.3 | Enviar vista ou lugar por e-mail | Fora |
| 11.4 | Login em serviços de terceiros | Fora |
| 11.5 | Leap Motion | Fora |

## 12. Aplicativo

| # | Funcionalidade | Prioridade |
|---|---|---|
| 12.1 | Cache em disco com limite configurável | P1 |
| 12.2 | Fontes de imagem e relevo configuráveis | P1 |
| 12.3 | Atribuição visível das fontes de dados | P1 |
| 12.4 | Interface em português e inglês | P1 |
| 12.5 | Windows | P1 |
| 12.6 | Linux e macOS | P2 |
| 12.7 | Baixar uma área para uso offline, se a fonte permitir | P2 |
| 12.8 | Extensões (plugins) | P3 |
| 12.9 | Desfazer e refazer (feito com Ctrl+Z e Ctrl+Y, até 100 passos, só nesta sessão do projeto) | P1 |
| 12.10 | Instalador para Windows, para usar o programa sem Node.js nem Git (pronto e testado em um Windows limpo; falta testar a atualização por uma publicação de verdade) | P1 |
| 12.11 | Perguntar antes de acessar endereços da rede local que venham em um projeto recebido | P1 |
| 12.12 | Avisar ao exportar ou compartilhar endereços que contenham senha ou chave de acesso | P1 |

## 13. Mapas importados

| # | Funcionalidade | Prioridade |
|---|---|---|
| 13.1 | Importar um mapa da web e exibi-lo no globo, colando a URL (XYZ/TMS) | P1 |
| 13.2 | Catálogo de mapas prontos para adicionar com um clique | P1 |
| 13.3 | Várias camadas de mapa: ordem, transparência, mostrar/ocultar | P1 |
| 13.4 | Importar mapas por WMS e WMTS (mesmo que 5.8; WMS feito, WMTS ainda não) | P2 |
| 13.5 | Importar mapa de arquivo local: MBTiles e PMTiles (GeoTIFF está em 5.7) | P2 |
| 13.6 | Importar fonte de relevo por URL | P2 |
| 13.7 | Exportar e importar a lista de mapas, para compartilhar | P2 |
| 13.8 | Catálogo público de mapas da web (NextGIS QMS), com favoritos e fonte, licença e situação de cada mapa; lista de mais de mil mapas, por link e WMS | P1 |

A referência são os plugins de mapas web do QGIS. Chaves de API de um mapa ficam fora da lista exportada (13.7).

## Decisões

1. **Tecnologia:** Electron, CesiumJS, TypeScript, React e Vite. Um [protótipo](../prototipo/README.md) mediu cerca de
   60 quadros por segundo antes da escolha.
2. **Mapas de fábrica:** satélite Blue Marble (NASA), OpenStreetMap e OpenTopoMap. De perto, o satélite
   usa o mosaico Landsat WELD de 1999, também da NASA, com cerca de 30 m por pixel. O mosaico Sentinel-2 da EOX ficou de fora porque é gratuito só para uso não comercial.
3. **Relevo:** Terrain Tiles (AWS Open Data).
4. **Projeto:** arquivo `.globolivre`, em JSON, salvo automaticamente.
5. **Licença:** GPLv3 ou posterior (`GPL-3.0-or-later`).

## Regras do projeto

- Nome, ícones, aparência, textos e shaders próprios.
- Código descompilado ou arquivos de outros programas não entram no repositório.
- KML é um padrão aberto do OGC: implementar pela especificação pública.
