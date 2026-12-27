# Novidades do GloboLivre

## 0.2.0 - em preparação

### Novo

- Mapas por serviço WMS: cole o endereço de um serviço de mapas, escolha um mapa do serviço e mostre-o no globo. O serviço precisa oferecer o sistema EPSG:3857.
- Arquivos de dados geográficos em formatos comuns, como Shapefile, GeoPackage e MapInfo (`.mif`), abertos e mostrados no globo.
- Leitura de coordenadas em UTM e em outros sistemas usados no Brasil. Se o arquivo não disser qual sistema usa, o programa pergunta.
- Prédios em 3D: um polígono com altura vira um prédio que sai do chão.
- Formatos de coordenadas, separador decimal e endereço escolhidos nas configurações do programa. Pelo botão direito, dá para copiar em outro formato sem mudar a configuração.
- Menu do botão direito no globo: criar marcador, copiar coordenadas, copiar endereço, copiar em outro formato, medir a partir daqui e centralizar a vista. Sobre um lugar seu, o menu traz também editar, ocultar e remover. Em dados ligados a um endereço, não há editar nem remover.
- Tamanho da fonte escolhido nas configurações: pequena, normal, grande ou muito grande.
- Atalhos de teclado que podem ser trocados nas configurações, com aviso quando uma tecla já está em uso e opção de voltar ao padrão.
- Mostrar ou ocultar todos os lugares de uma vez, com opção de desfazer.
- Abrir ou fechar todas as pastas de uma vez, inclusive as que estão dentro de outras.
- Ao abrir um projeto de outra pessoa que acessa a sua rede, o programa pergunta antes. Você pode permitir ou abrir sem acessar.
- Aviso antes de gravar ou exportar links que têm senha ou chave de acesso.

### Melhorado

- Arquivos com defeito ou muito grandes geram um aviso claro sobre o que não pôde ser lido, sem travar o programa.
- Links dentro de um KML que apontam para a rede local são recusados, com aviso.
- Atualizações de dados ligados não se acumulam: uma nova só começa quando a anterior termina.

### Corrigido

- Um projeto recebido com um endereço da rede local disfarçado agora também pede a sua permissão antes de acessar a rede.
- O projeto é salvo mesmo quando um antivírus ou um programa de nuvem está lendo o arquivo naquele instante. O programa tenta de novo por alguns segundos.
- O globo aparece logo ao abrir um projeto, mesmo que o servidor de relevo demore ou esteja fora do ar.
- Ao ir até um lugar pequeno, como um prédio, a vista chega perto e no centro.
- Uma mudança de lugares não entra mais em outro projeto por engano. Se isso acontecer, o programa recusa a gravação e avisa.
- Desfazer uma importação não remove os lugares que você criou ou moveu para dentro dela.
- Sair do projeto no meio de uma importação cancela a leitura e não deixa dados pela metade.

## 0.1.0 - 2026-12-26

### Novo

- Programa com janela própria e tela inicial de projetos.
- Criar projeto com nome, mapa base, relevo, local inicial, unidades e formato de coordenadas. Essas configurações podem ser mudadas depois.
- Abrir projetos salvos e ver a lista dos projetos recentes.
- Globo 3D com imagens de satélite e relevo.
- Voo animado até um lugar buscado ou marcado.
- Bússola, botões de zoom e barra de baixo com coordenadas, elevação e altitude.
- Mapas por endereço, com um catálogo de mapas prontos. Vários mapas podem ficar juntos, com ordem e transparência ajustáveis, e cada um pode ser mostrado ou ocultado.
- Atribuição das fontes dos mapas, na tela e na imagem salva.
- Busca por nome de lugar ou por coordenadas.
- Marcadores, caminhos e polígonos, com nome, cor e descrição. Pastas para organizar tudo.
- Medição de distâncias, perímetros e áreas, nas unidades escolhidas.
- Salvar a vista atual como imagem.
- KML e KMZ: abrir do computador ou por endereço, manter dados ligados a um endereço que se atualizam, e exportar.
- GeoJSON aberto do computador ou por endereço.
- Ao clicar em um elemento importado, a tabela com os dados dele.
- Configurações do programa: modo claro, escuro ou igual ao sistema, frase na tela inicial e atualização pelo próprio programa.
