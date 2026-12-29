# Novidades do GloboLivre

## 0.3.0 - em preparação

### Novo

- Relatar um problema abre no navegador o formulário do projeto, com a versão do programa já preenchida.
- Globo pelo teclado: setas movem a vista, Shift com as setas gira e inclina, + e − aproximam e afastam.
- Desfazer e refazer com Ctrl+Z e Ctrl+Y, até 100 passos nesta sessão do projeto.
- Ícone para cada marcador, com 12 opções. O ícone ainda não vai para KML e KMZ. Atenção: salvar um projeto com ícones pela versão 0.2.1 apaga esses ícones. Para esses projetos, use a versão 0.3.0.
- Catálogo de mapas da web: em **Adicionar mapa**, busque mapas por nome ou lugar, veja a fonte, a licença e a situação de cada um, e guarde favoritos (até 100). Catálogo: NextGIS QMS.
- A seção Catálogo na internet lista mais de mil mapas, por link e WMS, com filtro por tipo.
- Botões **Projeto** e **Programa** no topo do projeto, cada um com as suas configurações.
- **Visão padrão** volta ao local inicial do projeto, com o norte para cima.
- **Versão atual** aparece ao lado de Procurar atualizações.

### Corrigido

- Arquivos grandes travavam o globo e faziam o mapa sumir. Com um Shapefile de 4.274 áreas e 544 mil pontos, o globo passou de 68 segundos para cerca de 4 segundos até aparecer, e a memória passou de mais de 6 GB para cerca de 1,3 GB. Isso não garante que qualquer tamanho abra.
- Um WMS da NASA colado por endereço mostrava erro e agora traz as imagens no globo.
- A posição da câmera e o aviso de "fora da vista" às vezes demoravam a atualizar.

## 0.2.1 - 2026-12-27

### Novo

- Quando um mapa tenta acessar um aparelho da sua rede, o programa para e pergunta antes. O padrão é bloquear.
- Instalador para Windows, sem administrador: instala só para o seu usuário, com atalho no menu Iniciar e, se quiser, na área de trabalho.
- Na versão instalada, o programa avisa quando há versão nova. Com **Baixar e reiniciar**, ele baixa, confere o arquivo e instala.
- Dois cliques em um arquivo `.globolivre` abrem o projeto no GloboLivre.
- Configurações com o índice à esquerda, como na Documentação. As mudanças valem na hora.

### Melhorado

- A atualização da versão instalada pede cerca de 1,2 GB livre antes de baixar e confere o arquivo de novo antes de instalar. Se o Windows ou o antivírus bloquear o instalador, o programa avisa e a versão atual continua.
- Um projeto em servidor de rede pede confirmação antes de abrir, porque o Windows pode informar o seu nome de usuário ao servidor.
- Com uma ficha de lugar ou um desenho aberto, abrir outro projeto ou atualizar pede confirmação antes de descartar o que está em edição.
- A posição do globo é guardada mesmo quando você sai logo depois de movê-lo.
- Desinstalar o programa também apaga a cópia do instalador guardada para atualizações.
- A tela inicial mostra as miniaturas dos mapas prontos sem baixar nada de servidores de mapa.
- Altura de prédio: maior que zero e até 1000 metros (3280,84 pés). Um valor fora disso é recusado na ficha.

## 0.2.0 - 2026-12-27

### Novo

- Mapas por serviço WMS, como fotos aéreas de prefeituras e órgãos públicos, onde o serviço oferecer imagens detalhadas. Cole o endereço do serviço e escolha o mapa. O serviço precisa oferecer o sistema EPSG:3857.
- Menu do botão direito no globo: criar marcador, copiar coordenadas e endereço, medir a partir do ponto e centralizar a vista.
- Documentação do programa, com índice e busca. Abre no menu **Ajuda** ou pela tecla **F1**, e funciona sem internet.
- Bloco **Novidades** na tela inicial, com as mudanças mais recentes. **Ver todas** mostra o histórico completo.
- Arquivos de dados geográficos em formatos comuns, como Shapefile, GeoPackage e MapInfo (`.mif`), abertos e mostrados no globo (em teste).
- Leitura de coordenadas em UTM e em outros sistemas usados no Brasil. Se o arquivo não disser qual sistema usa, o programa pergunta (em teste).
- Prédios em 3D: um polígono com altura vira um prédio que sai do chão (em teste).
- Ao abrir um projeto recebido com um endereço da rede local disfarçado, o programa também pede a sua permissão antes de acessar a rede.
- Formatos de coordenadas, separador decimal e endereço escolhidos nas configurações do programa. Pelo botão direito, dá para copiar em outro formato sem mudar a configuração.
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
