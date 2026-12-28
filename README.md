<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="img/Vers%C3%A3o%20empilhada%2C%20fundo%20escuro%401x.png">
    <img src="img/Logo%20principal%401x.png" alt="GloboLivre" width="560">
  </picture>
</h1>

<p align="center">
  <strong>Explore o mundo com os mapas que você escolher.</strong><br>
  <em>Open source map viewer</em>
</p>

<p align="center">
  <a href="#estado-do-projeto"><img src="https://img.shields.io/badge/estado-em%20desenvolvimento-FFB915?style=flat-square&labelColor=2B0F3A" alt="Estado: em desenvolvimento"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-GPLv3%2B-FF5230?style=flat-square&labelColor=2B0F3A" alt="Licença: GPLv3 ou posterior"></a>
  <a href="#como-contribuir"><img src="https://img.shields.io/badge/contribui%C3%A7%C3%B5es-bem--vindas-FF5230?style=flat-square&labelColor=2B0F3A" alt="Contribuições bem-vindas"></a>
</p>

<p align="center">
  <a href="#a-ideia">A ideia</a> ·
  <a href="#veja-o-programa">Fotos</a> ·
  <a href="#primeira-versão">Primeira versão</a> ·
  <a href="#estado-do-projeto">Estado</a> ·
  <a href="#como-contribuir">Contribuir</a> ·
  <a href="#autor">Autor</a> ·
  <a href="#licença">Licença</a>
</p>

---

## A ideia

O GloboLivre será um globo 3D para computador, livre e de código aberto, em que **você escolhe os mapas**. Cole a URL
de um mapa da web e ele aparece no globo, como nos plugins de mapas do QGIS. Depois é só explorar, desenhar, medir e
salvar tudo em um projeto.

<p align="center">
  <img src="img/uso/globo.jpg" alt="Globo 3D mostrando o Rio de Janeiro visto de cima, com relevo e imagem de satélite, pastas de lugares, marcadores com ícones e um caminho sobre a orla de Copacabana." width="900">
  <br><sub>O Rio de Janeiro visto de cima: relevo, satélite, pastas de lugares, marcadores e um caminho.</sub>
</p>

> [!NOTE]
> O projeto está no **começo do desenvolvimento**. Já dá para rodar pelo código. O instalador para Windows está pronto.

## Primeira versão

O que terá:

| | Recurso | O que você poderá fazer |
|:---:|---|---|
| 🎈 | **Projetos** | Criar, configurar e reabrir projetos em uma tela inicial, com janela própria |
| 🌍 | **Globo 3D** | Navegar por imagens de satélite com relevo |
| 🗺️ | **Seus mapas** | Importar por URL (XYZ/TMS) ou de um catálogo, em camadas com transparência |
| 🔎 | **Busca** | Ir a um lugar pelo nome ou pelas coordenadas |
| 📍 | **Lugares** | Criar marcadores, caminhos e polígonos, organizados em pastas |
| 📏 | **Medição** | Medir distâncias, perímetros e áreas |
| 📂 | **KML e KMZ** | Abrir do computador ou por endereço HTTP, e salvar nesses formatos |
| 📷 | **Imagem** | Salvar a vista atual |

Também estão previstos cache em disco e interface em português e inglês.

Também abrirá dados profissionais, como GeoJSON, Shapefile, GeoPackage, MapInfo, GeoTIFF, 3D Tiles, GLB, OBJ e USD.

**Mais adiante:** WMTS, GPX, perfil de elevação, passeios e impressão. Mapas por serviço WMS já estão prontos.
Veja a [lista completa, com prioridades](docs/funcionalidades.md).

Para ver fotos de satélite, siga o guia de [mapas para importar](docs/mapas.md).

## Veja o programa

<table>
  <tr>
    <td align="center" valign="top"><img src="img/uso/predios.jpg" alt="Prédios em 3D, em vermelho, verde, amarelo e azul, sobre o mapa de ruas do OpenStreetMap no tema escuro." width="380"><br><sub>Prédios em 3D sobre o mapa de ruas, no tema escuro.</sub></td>
    <td align="center" valign="top"><img src="img/uso/catalogo.jpg" alt="Janela Adicionar mapa com a busca por sentinel, mostrando o detalhe de um mapa com fonte, licença e o botão Adicionar ao projeto." width="380"><br><sub>Catálogo de mapas da web, com fonte e licença.</sub></td>
    <td align="center" valign="top"><img src="img/uso/inicio.jpg" alt="Tela inicial, com o bloco de Novidades, a lista de projetos recentes e o formulário Novo projeto." width="380"><br><sub>Tela inicial de projetos.</sub></td>
  </tr>
</table>

Créditos das imagens: satélite da NASA (EOSDIS GIBS), © colaboradores do OpenStreetMap e catálogo NextGIS QMS.

## Estado do projeto

- [x] Lista de funcionalidades
- [x] Nome e identidade visual
- [x] Licença
- [x] Tecnologia: Electron, CesiumJS, TypeScript e React
- [x] Mapas de fábrica: satélite da NASA, OpenStreetMap e OpenTopoMap
- [x] Janela do programa e tela inicial de projetos
- [x] Configurações, modo escuro e frase aleatória na tela inicial
- [x] Atualização pelo Git, de dentro do programa
- [x] Globo com relevo e importação de mapas por URL
- [x] Marcadores, caminhos e polígonos
- [x] Busca, medição e salvar imagem
- [x] Pastas de lugares
- [x] KML, KMZ e GeoJSON, do computador ou por endereço HTTP; exportar em KML e KMZ
- [ ] Shapefile, GeoPackage e MapInfo (MIF/MID), com conversão de coordenadas e prédios erguidos pela altura (em teste)
- [ ] Outros formatos profissionais: GeoTIFF, 3D Tiles, GLB, OBJ e USD
- [ ] Interface em inglês
- [x] Formatos de coordenadas e endereços configuráveis
- [x] Documentação dentro do programa, pelo menu Ajuda e pela tecla F1, e bloco Novidades na tela inicial
- [x] Catálogo de mapas da web, com favoritos e detalhes de fonte e licença (catálogo: NextGIS QMS)
- [x] Globo pelo teclado, desfazer e refazer (até 100 passos) e ícone do marcador (12 opções; ainda não vai para KML e KMZ)
- [x] Menu do botão direito no globo, tamanho da fonte, atalhos configuráveis, marcar e desmarcar lugares, e abrir e fechar pastas
- [x] Instalador para Windows, testado em um Windows limpo (falta testar a atualização por uma publicação de verdade)

## Instalar no Windows

Baixe `GloboLivre-Instalador-X.Y.Z.exe` em https://github.com/Bieelogrom/GloboLivre/releases/latest e execute. Não é preciso Git, Node.js nem permissão de administrador. O instalador ainda não tem assinatura digital, então o Windows pode pedir confirmação.

## Rodar pelo código

Você precisa do [Node.js](https://nodejs.org) 22.18 ou mais novo.

```sh
npm install
npm start
```

No Windows, também dá para abrir com dois cliques em `GloboLivre.cmd`, que instala o que faltar.

Na versão pelo código, para atualizar use **Configurações → Procurar atualizações**. Isso exige ter baixado o projeto com `git clone`; mudanças suas nunca são sobrescritas. Na versão instalada, a atualização vem das publicações no GitHub, com conferência do arquivo baixado.

Para testar: `npm test` (regras do projeto) e `npm run test:tela` (abre o programa e usa as telas).

Para refazer as fotos de `img/uso`, rode `npm run build` e depois `node ferramentas/fotos.mjs`.

## Para quem publica

- Gere o instalador com `npm run instalador`. O arquivo sai na pasta `instalador/`.
- Depois, rode `npm run instalador:conferir`. Ele confere se o pacote não leva caminhos do computador e recusa as opções de depuração. Publique só se terminar com "Pacote conferido.".
- Nunca publique o pacote de teste, com nome `GloboLivre-TESTE-X.Y.Z.exe`. Ele é gerado com `--para-testes` e aceita depuração remota. Os parâmetros `--versao` e `--espaco-minimo` só valem junto com `--para-testes`.
- Crie a publicação com a tag `vX.Y.Z`, igual à versão de `package.json`, e envie o `.exe` com o nome `GloboLivre-Instalador-X.Y.Z.exe`, sem mudar o nome.
- O programa instalado procura essa tag e confere o arquivo pela soma SHA-256 que o GitHub calcula. Por isso, não altere o arquivo depois de publicado.

## Como contribuir

Para relatar um problema, use **Ajuda → Relatar um problema** no programa, que abre o formulário do projeto. Para sugerir algo da [lista de funcionalidades](docs/funcionalidades.md), abra uma issue.

> [!IMPORTANT]
> Não envie código descompilado, shaders, ícones, texturas, textos ou outros arquivos de programas de terceiros. O
> projeto terá código, nome e visual próprios.

## Identidade visual

O símbolo é um balão cujo envelope é o próprio globo. Os arquivos estão na pasta [img](img).

| Símbolo | Ícone do aplicativo | Cores |
|:---:|:---:|:---:|
| <img src="img/S%C3%ADmbolo%20%28fundo%20transparente%29%401x.png" alt="Balão coral com os continentes em creme e cesto amarelo" width="200"> | <img src="img/Avatar%20e%20%C3%ADcone%20do%20app%401x.png" alt="Balão creme sobre fundo coral" width="200"> | <img src="img/Cores%401x.png" alt="Paleta: Coral #FF5230, Ameixa #2B0F3A, Creme #FFF3DC e Sol #FFB915" width="200"> |

## Autor

**Gabriel Ferreira Amorim** · São Paulo

Estudante de Análise e Desenvolvimento de Sistemas (ADS) na Fatec Zona Leste e estagiário em Engenharia de Rede de
Acesso.

> Criei o GloboLivre porque quero que as pessoas continuem tendo a capacidade de explorar o mundo sem ficarem limitadas
> a uma ferramenta com barreiras de dinheiro ou a uma megacorporação.

[Conecte-se comigo no LinkedIn](https://www.linkedin.com/in/gabrielfav/)

## Licença

Copyright (C) 2026 Gabriel Ferreira Amorim e colaboradores do GloboLivre.

Distribuído sob a [GNU General Public License, versão 3](LICENSE) ou, a seu critério, qualquer versão posterior
(`GPL-3.0-or-later`). O programa é oferecido sem nenhuma garantia. Ao contribuir, você concorda em licenciar sua
contribuição nos mesmos termos.

---

<p align="center">
  <sub>Projeto independente. Cada mapa importado está sujeito aos termos de uso do seu provedor.</sub>
</p>
