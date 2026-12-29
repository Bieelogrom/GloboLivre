# Ajuda do GloboLivre

O GloboLivre é um globo 3D para o computador. Você escolhe os mapas que cobrem o globo, desenha lugares, mede distâncias e áreas e guarda tudo em um projeto. Esta ajuda explica cada parte do programa, para quem nunca usou um programa de mapas.

## Primeiros passos

No Windows, há duas formas de usar o GloboLivre.

**Instalador.** O arquivo `GloboLivre-Instalador-X.Y.Z.exe` está na página de versões do projeto: https://github.com/Bieelogrom/GloboLivre/releases/latest . Ele não precisa de Git, de Node.js nem de permissão de administrador. Instala só para o seu usuário, cria o atalho no menu Iniciar e, se você marcar a opção, um atalho na área de trabalho.

O Windows pode mostrar um aviso de editor desconhecido, porque o instalador ainda não tem assinatura digital. Isso aparece na tela como um aviso do Windows. Clique em **Mais informações** e depois em **Executar assim mesmo**. Faça isso só com o arquivo baixado da página oficial do projeto, que é o endereço acima. Se o Controle Inteligente de Aplicativos do Windows estiver ligado, ele pode bloquear o programa mesmo assim.

**Código do projeto.** Para rodar pelo código, você precisa do Node.js, na versão 22.18 ou mais nova. Dê dois cliques em `GloboLivre.cmd`, dentro da pasta do programa. Ele instala o que faltar e abre o programa.

Ao abrir o programa, aparece a **tela inicial**. Ela tem a lista de **Recentes**, o botão **Abrir projeto…** para escolher um arquivo, o formulário **Novo projeto** e, na lateral, os botões **Documentação** e **Configurações**. Acima do formulário aparece o bloco **Novidades**, com as mudanças da versão mais recente.

Um projeto aberto mostra estas partes:

- **Barra de menus**, no alto: Arquivo, Editar, Adicionar, Ver, Ferramentas e Ajuda. Quase tudo o que o programa faz está ali.
- **Nome do projeto** e o aviso **Salvo**, que mostra se as mudanças já foram gravadas. O botão **← Projetos** volta à tela inicial.
- **Painel lateral**, à esquerda, com três partes: **Buscar**, **Lugares** e **Mapas**. Ele pode ser escondido.
- **Globo**, no centro. É ali que você navega e desenha.
- **Barra de ferramentas**, sobre o globo: mostrar ou ocultar o painel, Marcador, Caminho, Polígono, Medir, Salvar imagem. No canto direito, os botões **Projeto**, que abre as configurações do projeto, e **Programa**, que abre as configurações do programa.
- **Controles**, no canto do globo: bússola, 3D, + e −.
- **Barra de baixo**: coordenadas do ponto sob o mouse, elevação, avisos e altitude da câmera.

## Instalar, guardar e desinstalar

Na versão instalada, o programa fica na pasta do seu usuário. Não é preciso permissão de administrador para instalar nem para atualizar.

Onde ficam as coisas:

- **Projetos**: no lugar que você escolheu ao salvar. A janela sugere a pasta Documentos. Os projetos não ficam dentro da pasta do programa.
- **Configurações, lista de recentes, permissões da rede local e favoritos de mapas**: na pasta de dados do programa, que normalmente é `AppData\Roaming\GloboLivre`. Os favoritos ficam em um arquivo próprio, `favoritos.json`, separado das configurações.

Para desinstalar, abra **Aplicativos** nas configurações do Windows e escolha o GloboLivre. O desinstalador remove o programa, o atalho da área de trabalho e a associação dos arquivos `.globolivre`. Ele mantém as configurações, a lista de recentes, as permissões da rede local, os favoritos de mapas e os seus projetos. Também apaga a cópia do instalador guardada para atualizações. Em uma atualização, o atalho da área de trabalho que você criou fica como está.

A versão instalada e a versão pelo código abrem os mesmos arquivos `.globolivre`. Um projeto salvo em uma delas abre na outra.

Na versão instalada, dois cliques em um arquivo `.globolivre` abrem o projeto no GloboLivre.

## Projetos

Um projeto guarda os mapas, os lugares, as pastas, os dados ligados, a vista do globo e as configurações. Ele é salvo em um arquivo com a extensão `.globolivre`.

### Criar um projeto

1. Na tela inicial, digite o **Nome** do projeto.
2. Escolha o **Mapa base**: Satélite (NASA), Ruas (OpenStreetMap), Topográfico (OpenTopoMap) ou **Seu mapa**, para colar o endereço de outro mapa.
3. Escolha o **Local inicial**: Brasil, Mundo, São Paulo, Rio de Janeiro, Lisboa ou **Digitar coordenadas**, com latitude e longitude em graus.
4. Confira **Unidades**, **Coordenadas** e **Mostrar relevo 3D**. Os valores iniciais vêm das configurações do programa.
5. Clique em **Criar projeto** e escolha onde guardar o arquivo. A janela sugere a pasta Documentos e o nome do projeto.

Um serviço WMS não serve como mapa base na criação. Crie o projeto com outro mapa base e adicione o serviço depois, em **Adicionar mapa**.

### Abrir um projeto

Clique em **Abrir projeto…** e escolha um arquivo `.globolivre`. Um projeto em servidor de rede, com um endereço como `\\servidor\pasta`, só é aberto depois de uma pergunta: o Windows pode informar o seu nome de usuário ao servidor. A lista de **Recentes** não consulta esses servidores sozinha. Unidades com letra, como `Z:`, e a janela **Abrir** não passam por essa pergunta.

Se houver uma ficha de lugar ou um desenho ainda não guardado, abrir outro projeto ou atualizar pede confirmação antes de descartar essas mudanças. Você também pode clicar em um item da lista **Recentes**, que guarda até 12 projetos.

Se o arquivo foi movido ou apagado, o item aparece como **Arquivo não encontrado**. O botão **×** tira o projeto da lista, mas não apaga o arquivo.

### Salvamento automático

Cada mudança é gravada sozinha, logo depois de feita. O aviso **Salvo** mostra o estado: **Salvando…** enquanto grava e **Não foi possível salvar** quando algo falha. Nesse caso, clique em **Tentar de novo**. Para gravar na hora, use **Ctrl+S**.

Ao voltar à tela inicial, o programa grava antes de sair. Se você sair logo depois de mover o globo, a posição da vista também é guardada. Se não conseguir, avisa e pergunta se você quer sair mesmo assim.

Um projeto pode ter até 200 MB. Acima disso, o programa não grava e avisa. O arquivo anterior continua como estava.

### O arquivo `.globolivre`

É um arquivo de texto. Além dos lugares e das configurações, ele guarda o endereço completo de cada mapa e de cada dado ligado, inclusive as chaves de acesso que esses endereços tiverem. Veja **Privacidade e segurança**.

### Configurações do projeto

Clique em **Projeto** na barra de ferramentas, ou vá em **Ferramentas > Configurações do projeto…**. Ali você muda o **Nome**, as **Unidades**, o formato das **Coordenadas** e se o **Mostrar relevo 3D** fica ligado. A mudança fica salva no projeto.

## Navegar no globo

O globo gira, aproxima e inclina com o mouse. A barra de baixo mostra as coordenadas do ponto que está sob o cursor.

### Com o mouse

- Arraste com o **botão esquerdo** para girar e mover o globo.
- Gire a **roda do mouse** para aproximar e afastar.
- Arraste com o **botão direito** para aproximar e afastar.
- Arraste com o **botão do meio**, ou com **Ctrl** e o botão esquerdo, para inclinar a vista.

Um clique com o botão direito, sem arrastar, abre o menu descrito em **Menu do botão direito**.

### Pelo teclado

Clique no globo, ou use a tecla Tab, para dar foco a ele. Depois:

- **Setas**: movem a vista.
- **Shift com as setas**: giram e inclinam a vista.
- **+** e **−**, ou **PageUp** e **PageDown**: aproximam e afastam.
- **Shift+F10**: abre o menu do botão direito no centro da tela.

Essas teclas são fixas e não podem ser trocadas.

### Botões do canto

- **N**, a bússola: gira a vista para o norte, que fica no topo.
- **3D**: alterna entre ver o globo de lado, inclinado, e ver de cima.
- **+**: aproxima.
- **−**: afasta.
- **Visão padrão**: volta ao local inicial do projeto, com o norte para cima e a vista de cima. Projetos feitos antes da versão 0.3.0 voltam à vista do Brasil.

Os mesmos comandos estão no menu **Ver**, com os nomes Norte para cima, Inclinar ou ver de cima, Aproximar e Afastar.

### Barra de baixo

- À esquerda: as **coordenadas** do ponto sob o mouse, no formato escolhido no projeto. Quando o relevo está ligado, aparece também a **elevação** desse ponto.
- No centro: o aviso **Este mapa não tem mais detalhe**, quando a vista passa do que o mapa consegue mostrar. Veja **Mapas**.
- À direita: a **altitude da câmera**, que é a altura da vista, nas unidades do projeto. Ela conta desde o nível do mar. Por isso, com o relevo ligado, em lugares altos (como boa parte de São Paulo, acima de 700 metros), a imagem pode ficar borrada se a vista chegar perto demais do chão.

### Painel lateral

Para ganhar espaço, esconda o painel pelo botão da barra de ferramentas ou por **Ver > Painel lateral**.

### Voar até um lugar

Ao buscar um lugar, ao clicar no nome de um lugar na lista ou ao clicar no nome de uma pasta, a câmera voa até ele, em uma animação.

## Buscar

O campo **Lugar ou coordenadas** fica no alto do painel lateral. Digite e aperte **Enter**, ou clique em **Ir**.

- **Coordenadas**: digite latitude e longitude. Formatos aceitos: `-23.55, -46.63`, `-23.55 -46.63`, `-23,55 -46,63` e `-23,55; -46,63`. Também aceitos, com graus, minutos e segundos (segundos opcionais) e o hemisfério no fim de cada parte: `23° 33' 41,0" S, 46° 39' 21,2" O` e `23° 33,683' S, 46° 39,353' O`. As letras N, S, L, O, E e W valem, em maiúsculas ou minúsculas. Nos minutos e segundos, também valem as aspas curvas e os apóstrofos comuns. A latitude vai até 90 e a longitude até 180. O programa vai direto ao ponto, sem usar a internet. Tudo o que o programa copia pode ser colado na busca. Um texto que não é coordenada vai para a busca de lugares, exceto os só com números (veja abaixo).
- **Nome de lugar ou endereço**: o programa consulta o Nominatim, um serviço de busca de nomes e endereços do OpenStreetMap. Só o texto digitado é enviado. Os resultados aparecem em uma lista de até 6 itens. Se houver um único resultado, o globo vai direto até ele.

Um texto só com números que não são coordenadas mostra o aviso **Não reconheci esses números. Para coordenadas, escreva a latitude e a longitude, como -23,55 -46,63. Para um CEP, escreva os 8 números, como 01310-100.** e não vai para a busca. A exceção é o CEP, com traço ou com 8 dígitos seguidos: ele segue para a busca de lugares.

Mensagens comuns: **Nada encontrado. Tente outro nome.** aparece quando a busca não acha nada. **A busca não respondeu. Confira sua conexão.** aparece quando não há internet. Para fechar a lista de resultados, aperte **Esc**.

## Lugares e pastas

A seção **Lugares**, no painel lateral, mostra tudo o que está no projeto em forma de árvore: pastas, lugares e dados ligados a um endereço.

### Mostrar e ocultar

- Marque ou desmarque a caixinha ao lado de um lugar ou de uma pasta para mostrar ou ocultar no globo. Ao ocultar uma pasta, todos os lugares dentro dela somem.
- A caixa **Todos**, no topo da seção, mostra ou oculta de uma vez os lugares, as pastas e os dados ligados do projeto. Com alguns marcados, a caixa fica em um estado intermediário. A ação pode ser desfeita pelo botão **Desfazer** que aparece logo depois.
- Os itens que a própria fonte de um dado ligado manda ocultar continuam ocultos. **Todos** não os mostra.
- Os mesmos comandos estão no menu **Ver**, em **Marcar todos os lugares** e **Desmarcar todos os lugares**.

### Abrir e fechar pastas

- Clique na seta ao lado de uma pasta para abrir ou fechar.
- Ao lado de **Todos**, os botões de abrir e fechar todas as pastas abrem ou fecham de uma vez todas as pastas, inclusive as que estão dentro de outras. O menu **Ver** tem os mesmos comandos, **Abrir todas as pastas** e **Fechar todas as pastas**.
- Uma pasta com muitos itens dentro começa fechada.

### Criar e organizar

- **Nova pasta**, no painel ou em **Adicionar > Pasta de lugares…**, cria uma pasta. Dentro de uma pasta podem existir outras pastas.
- Arraste um lugar ou uma pasta sobre outra pasta para colocá-lo dentro dela. Para tirar um lugar ou uma pasta de dentro de outra, arraste-o e solte-o sobre um lugar que esteja fora das pastas.
- Clique no nome de uma pasta para ir até tudo o que há dentro dela.
- Clique no lápis da pasta para mudar o nome ou removê-la.

### Remover

- Remover uma pasta remove também tudo o que está dentro dela. Logo depois aparece o botão **Desfazer**, por alguns segundos.
- Para remover um lugar, abra a ficha dele e clique em **Remover**. Também aparece **Desfazer**.

A lista mostra até 300 lugares de uma mesma pasta. Os outros continuam no globo, e a lista indica quantos são.

### Lugares importados e dados ligados

Lugares que vieram de um arquivo importado entram no projeto como cópia. Eles podem ser editados como os seus. Os dados ligados a um endereço não podem ser editados. Para eles, use **Ver informações**. Veja **Dados ligados a um endereço**.

## Marcador, caminho e polígono

Use os botões **Marcador**, **Caminho** e **Polígono** da barra de ferramentas, ou o menu **Adicionar**.

- **Marcador**: um clique no ponto desejado. Pronto. Na ficha do lugar, você escolhe um ícone entre 12 opções. O ícone aparece no globo, mas ainda não vai para os arquivos KML e KMZ exportados.
- **Caminho**: clique em cada ponto da linha. São necessários pelo menos 2 pontos.
- **Polígono**: clique em cada canto da área. São necessários pelo menos 3 pontos. O programa fecha a forma sozinho.

Para terminar um caminho ou um polígono, dê **duplo clique**, aperte **Enter** ou clique em **Concluir**. Enquanto desenha, **Backspace** apaga o último ponto, **Esc** cancela o desenho, e o botão **Desfazer ponto** também apaga o último. No painel de desenho aparecem a distância ou o perímetro e, no polígono, a área, ao vivo.

Depois de concluir, abre-se a ficha do lugar:

- **Nome**, e **Descrição**, um texto livre de até 5000 caracteres.
- **Cor**, escolhida entre seis cores da paleta do programa.
- **Altura em metros** (ou em pés, se o projeto usa pés e milhas), só no polígono e opcional. Precisa ser maior que zero e até 1000 metros (3280,84 pés). A ficha recusa valor fora disso e não aceita separador de milhar: digite 1000, não 1.000. O que você digitou continua na tela, para corrigir. Com altura, o polígono vira um prédio que sai do chão. Veja **Abrir arquivos de dados**.
- **Pasta**, se você tiver criado pastas.

**Guardar** grava o lugar. **Cancelar**, ou **Descartar** no caso de lugar novo, fecha sem gravar.

Para editar depois, clique no lugar no globo ou no lápis dele na lista.

## Medir

Clique em **Medir** na barra de ferramentas, ou vá em **Ferramentas > Medir distância e área**. Depois, clique em dois ou mais pontos.

- Em uma linha, o painel mostra a **distância** total.
- Em uma área, o painel mostra o **perímetro**. Com três pontos ou mais, mostra também a **área**, como se a linha fosse fechada.
- **Desfazer ponto** apaga o último ponto. **Limpar** recomeça a medição. **Fechar** encerra a ferramenta.

A medição não vira lugar e não fica salva no projeto. Ela some quando você fecha a ferramenta.

As unidades vêm do projeto: metros e quilômetros, pés e milhas, ou pés e milhas náuticas. A área aparece na unidade que melhor cabe no tamanho, como metros quadrados, hectares ou quilômetros quadrados.

## Mapas

Os mapas cobrem o globo. Cada mapa é uma camada: as camadas de cima tapam as de baixo. O painel **Mapas** lista as camadas do projeto.

### Ordem, transparência e remoção

- O primeiro mapa da lista fica por cima. Use as setas **↑** e **↓** para mudar a ordem.
- A barra **Opacidade**, de cada mapa, deixa o mapa mais ou menos transparente.
- A caixinha ao lado do nome mostra ou oculta o mapa.
- O botão **×** remove o mapa do projeto.

Se uma parte do mapa não carregar, aparece o aviso **Parte deste mapa não carregou**. Isso costuma acontecer por falta de internet ou por falha no servidor do mapa.

### Relevo 3D

Marque **Relevo 3D** no painel **Mapas**, ou vá em **Ver > Relevo**, para mostrar montanhas e vales. Com o relevo ligado, a barra de baixo também mostra a elevação do ponto sob o mouse. Os dados de altura vêm de um serviço aberto, o Terrain Tiles, hospedado pela Amazon. Se eles não chegarem, o globo fica liso, e o programa tenta de novo sozinho.

### Adicionar mapa

Em **Adicionar mapa**, ou em **Adicionar > Mapa da web…**, abre uma janela com um índice à esquerda. Cada item do índice é uma seção:

- **Colar um endereço**: o formulário para colar o endereço de um mapa ou de um serviço WMS. Veja abaixo.
- **Mapas prontos**: Satélite (NASA), Ruas (OpenStreetMap) e Topográfico (OpenTopoMap). Clicar em um mapa só o escolhe; para adicioná-lo ao projeto, use **Adicionar ao projeto**.
- **Favoritos**: os mapas que você marcou com **Favoritar**. Os favoritos valem para todos os projetos, e cabem até 100.
- **Por tema**: uma seção para cada tema dos mapas prontos: Satélite, Ruas e Topográfico.
- **Catálogo na internet**: a lista de todos os mapas de um catálogo público, o NextGIS QMS, por link e WMS (mais de mil), com filtro por tipo. Veja abaixo.

A janela tem uma busca por nome ou lugar. Nas seções de mapas prontos, favoritos e temas, ela filtra a lista. **Buscar**, ou a tecla Enter, em qualquer seção envia o texto ao catálogo na internet e abre a seção **Catálogo na internet** com o resultado. **Fechar** fica no alto da janela.

Clicar em um mapa da lista só o escolhe e abre o detalhe dele: fonte, licença, termos de uso e situação. A situação pode ser **Funcionando**, **Com falhas** ou **Sem informação**, e vem do catálogo, por isso pode estar desatualizada. O botão **Favoritar** guarda o mapa na seção Favoritos. Quem adiciona o mapa ao projeto é o botão **Adicionar ao projeto**, dentro do detalhe. Se o mapa já estiver no projeto, o botão mostra **Já está no projeto**.

Uma licença não informada não quer dizer uso livre. Quando o catálogo não diz como o mapa pode ser usado, o detalhe mostra **Licença não informada**. Antes de usar em trabalho ou publicar imagens, confira com o responsável pelo mapa. A licença também pode mudar com a versão do mapa, então confira a que aparece no detalhe. A licença mostrada no catálogo foi informada por quem cadastrou o mapa: a tela diz **Informada por quem cadastrou o mapa no catálogo.**, e o nome do site de origem aparece ao lado dos links de licença e de termos. Quando o mapa é um serviço WMS do catálogo, o detalhe também mostra as taxas e as restrições de uso que o serviço informa. Ao abrir o mesmo mapa pelos favoritos, essas informações não aparecem.

Alguns mapas do catálogo não abrem no programa. O detalhe diz o motivo. Os mais comuns são: o mapa não informa a projeção dos mapas da web (EPSG:3857); o programa só abre mapas TMS (XYZ) e WMS; o endereço usa um formato que o programa não abre; o endereço leva a chave de acesso de outra pessoa. Serviços de grandes empresas de mapas ficam de fora do catálogo, porque não há confirmação de que o dono permita o uso em outros programas.

Ao abrir a seção **Catálogo na internet**, a lista de mapas aparece, com o filtro **Tipo** (Todos, Por link ou WMS). Digitar e apertar **Buscar** filtra pelo texto. Limpar a busca volta à lista. Se parte da lista não carregar, aparece um aviso com o botão **Tentar de novo**.

Catálogo: NextGIS QMS (qms.nextgis.com). Pelo catálogo, a lista de mapas de um serviço WMS vai até 10 MB. Se for maior, use **Colar um endereço**.

### Colar um endereço

Em **Colar um endereço**, informe:

- **Endereço**: começa com `https://` ou `http://` e tem `{z}`, `{x}` e `{y}`, que o programa troca pela posição de cada pedaço do mapa. Um exemplo é `https://servidor/{z}/{x}/{y}.png`. Também vale o endereço de um serviço WMS. Veja **Serviço WMS**. Um endereço com mais de 2000 caracteres é recusado, com aviso.
- **Nome**: como o mapa aparece na lista.
- **Autor ou fonte**: a atribuição do mapa. Ela aparece na tela e na imagem salva.
- **Nível máximo de detalhe**: até onde o mapa tem imagens. O padrão é 19. Se não souber, deixe o padrão. Esse campo não aparece para serviços WMS.

Cada serviço de mapas tem termos de uso próprios, que podem mudar. Confira antes de usar e mantenha a atribuição. O guia `docs/mapas.md`, dentro da pasta do programa, traz endereços testados e os termos de cada um.

### Serviço WMS

WMS é um padrão para serviços de mapas: o servidor de um órgão ou de uma empresa entrega imagens do mapa sob pedido, e o GloboLivre mostra essas imagens sobre o globo.

Para adicionar um serviço WMS:

1. Em **Adicionar mapa**, abra **Colar um endereço** e cole o endereço do serviço. Se o botão **Ver mapas do serviço** não aparecer, o programa não reconheceu o endereço como WMS: tente acrescentar `?service=WMS` ao final dele, ou `&service=WMS` se ele já tiver outros parâmetros.
2. Clique em **Ver mapas do serviço**. O programa lê a lista de mapas que o serviço oferece. Se houver só um, ele já vem escolhido.
3. Se houver mais de 8 mapas, use o campo **Filtrar mapas** para achar o que procura. A lista mostra até 200 de uma vez.
4. Escolha um mapa da lista.
5. Confira o **Nome** e o campo **Autor ou fonte**. Eles podem vir do serviço, com o nome técnico do mapa, e podem ser trocados. O que você editar fica, mesmo se trocar de mapa na lista.
6. Clique em **Adicionar**.
7. Se o mapa ficar fora da vista, aparece um aviso com o botão **Ir até o mapa**.

Antes de adicionar, as taxas e as restrições de uso que o serviço informar aparecem na tela. Confira-as.

Limites:

- O serviço precisa oferecer o sistema de coordenadas EPSG:3857, ou os códigos 900913, 102100 ou 102113. Sem ele, o programa avisa que nenhum mapa pode ser mostrado.
- O serviço precisa permitir que outros programas mostrem as imagens. Quando não permite, a lista abre, mas a imagem não aparece no globo.
- A lista traz até 20.000 mapas, e o serviço pode ter até 50 MB de lista. Se tiver mais, a lista mostra o que coube, e um aviso diz quantos mapas ficaram de fora. Listas muito grandes podem travar a janela por um ou dois segundos.
- Quando o filtro esconde o mapa escolhido, o botão **Adicionar** fica desativado. Mostre o mapa de novo pelo filtro ou escolha outro.
- Mapas cujo nome tem `{` ou `}` não aparecem na lista.
- Pode ser mais lento que um mapa comum, porque cada pedaço da imagem é pedido ao servidor do serviço. Ao clicar em **Ver mapas do serviço**, a lista de mapas também é pedida ao servidor.
- Um endereço com senha ou chave fica salvo no arquivo do projeto, como nos outros mapas. Veja **Privacidade e segurança**.

### Por que o satélite fica borrado de perto

Uma imagem de satélite tem um limite de detalhe: cada pixel, o menor ponto da imagem, cobre uma certa distância no chão. O Satélite (NASA) do programa cobre o planeta inteiro. De longe, ele fica bom. De perto, o detalhe acaba e a imagem fica borrada. Quando a vista se aproxima, ele passa a usar uma imagem de 1999, feita por satélites Landsat, com cerca de 30 metros por pixel. Por isso, ruas e casas não aparecem nele. Para ruas, use o mapa Ruas (OpenStreetMap).

Quando a vista passa do detalhe disponível, a barra de baixo mostra **Este mapa não tem mais detalhe**. Para ver mais de perto, adicione um mapa de maior resolução. Um exemplo é o Sentinel-2 da EOX, com cerca de 10 metros por pixel. Ele é gratuito só para uso pessoal e não comercial, por isso não vem no programa. O endereço e os termos estão em `docs/mapas.md`.

## Abrir arquivos de dados

Em **Adicionar > Dados de arquivo ou endereço…**, ou em **Arquivo > Abrir arquivo de dados…**, escolha um arquivo do computador ou informe um endereço da internet. Enquanto o arquivo é lido, aparece **Lendo os dados…**, com o botão **Cancelar**.

O que entrou no projeto aparece como uma pasta nova, com o nome do arquivo. O globo vai até os dados, e um aviso permite **Desfazer**.

### Formatos que o programa abre

- **KML e KMZ**: formatos de lugares e desenhos. O KMZ é um KML compactado.
- **GeoJSON**: arquivos `.geojson` ou `.json`.
- **Shapefile**: um formato comum de dados geográficos, feito de vários arquivos. Escolha o `.shp`, que precisa estar junto dos arquivos `.dbf`, `.shx` e `.prj`, com o mesmo nome e na mesma pasta. Também vale um `.zip` com esses arquivos.
- **GeoPackage**: arquivos `.gpkg`.
- **MapInfo** em MIF e MID: arquivos `.mif`, com o `.mid` de mesmo nome, quando houver.

### O que ainda não abre

Ainda não são lidos: arquivos `.tab` do MapInfo, GeoTIFF, modelos 3D (GLB, OBJ e USD), 3D Tiles, arquivos GPX, CSV e TXT, e mapas WMTS. Os serviços WMS já funcionam: veja **Serviço WMS**, na seção **Mapas**.

Para um `.tab`, exporte do MapInfo no formato MapInfo Interchange (`.mif`). No QGIS, exporte como MapInfo MIF ou GeoPackage.

Em um KML, ainda não aparecem imagens sobrepostas, modelos 3D, passeios, ícones próprios nem alturas acima do chão.

### Limites

- Até 100 MB por arquivo. Isso vale também para KMZ e ZIP.
- Até 10 mil lugares por leitura. Se houver mais, o excesso fica de fora e o aviso informa.
- Até 2 milhões de pontos, contando os vértices de linhas e áreas.

Em projetos com muitos pontos (mais ou menos 40 mil), o contorno aparece simplificado quando você está longe e ganha detalhe ao aproximar. Isso muda só o desenho na tela: o projeto, a exportação, a medição e a ficha usam todos os pontos. Se o desenho do globo falhar, veja **Quando o desenho do globo falha**. Não há garantia de que qualquer tamanho abre: arquivos muito grandes podem não caber na memória do computador.

Quando algo não pode ser lido, o aviso mostra o que ficou de fora, com o título **Não mostrado**.

### Quando o desenho do globo falha

Se o desenho do globo falhar, por falta de memória ou por um problema da placa de vídeo, o programa tenta refazê-lo sozinho, sem fechar o projeto. O que você vê depende de quantas falhas seguidas houve:

- Na primeira falha, o globo volta com tudo desenhado, mas com contornos menos detalhados e sem seguir o relevo.
- Na segunda, ficam só as linhas e áreas mais leves, além dos marcadores.
- Na terceira, ficam só os marcadores.
- Na quarta, nenhum lugar aparece no globo.
- Na quinta, o globo para. Feche e abra o projeto de novo para voltar.

Depois de 5 minutos sem falhar, a contagem recomeça e o desenho completo volta. Se o globo falhar de novo logo depois dessa volta, o desenho completo não volta mais até você reabrir o projeto.

Nada disso muda os dados do projeto, e a última edição é salva quando só o globo falha. Se o programa inteiro for encerrado, por exemplo por falta de memória, não há essa garantia. Na primeira falha, o aviso diz **O desenho do globo falhou e foi refeito. Nada do seu projeto foi perdido.** A partir da segunda, diz **O globo teve um problema e pode não estar mostrando tudo.**

### Sistema de coordenadas, de forma simples

Coordenadas são os números que dizem onde um ponto está. A forma mais comum é latitude e longitude em graus, como `-23,55` e `-46,63`. Muitos mapas oficiais usam outro sistema, em metros, como o UTM. Nesse caso, cada ponto tem um número de leste e um número de norte.

Um arquivo deveria dizer em qual sistema está. Quando diz, o programa converte sozinho. Quando não diz, aparece a pergunta **Sistema de coordenadas**: escolha da lista ou clique em **Outro código EPSG…** e digite o número do sistema, por exemplo `31983`. Esses números vêm de uma lista internacional de sistemas, chamada EPSG. Se você não souber qual é, pergunte a quem criou o arquivo.

Sem o sistema certo, os lugares caem em outro ponto do mundo. O sistema SAD69 e o Córrego Alegre têm precisão de cerca de 5 metros.

### Prédios pela altura

Um polígono com altura vira um prédio: ele sai do chão e sobe até a altura informada. A altura pode vir do arquivo, em campos com nomes como `height`, `altura` ou `building:height`. Você também pode digitar a altura na ficha do lugar. O campo se chama Altura em metros, ou Altura em pés se o projeto usa pés e milhas. Alturas de zero ou acima de 1000 metros não são usadas: o polígono entra sem volume, e a importação avisa.

### Atributos e descrições

Clique em um elemento importado para abrir a ficha dele, que traz a tabela de atributos do arquivo. Descrições com HTML aparecem como texto simples, sem o código.

### Links dentro de um KML

Um KML pode apontar para outros arquivos na internet. O programa baixa esses links, até 20 no total e com até 3 níveis de profundidade. Os que não abrem aparecem em **Não mostrado**. Um link dentro de um KML não pode levar à rede local do seu computador. Veja **Privacidade e segurança**.

## Dados ligados a um endereço

Em **Adicionar dados**, informe um endereço de KML, KMZ, GeoJSON, Shapefile em ZIP, GeoPackage ou MapInfo. Um endereço com mais de 2000 caracteres é recusado, com aviso. Escolha uma destas opções:

- **Importar uma cópia**: os dados vão para o projeto e podem ser editados. Eles não acompanham a fonte.
- **Manter ligado ao endereço**: o programa guarda só o endereço e baixa os dados. Os dados não podem ser editados, e acompanham a fonte.

Os dados ligados aparecem na seção **Lugares**, com a opção **Atualizar** de cada um. O intervalo de atualização pode ser: só ao abrir ou quando você pedir, que é o padrão; a cada minuto; a cada 5, 15 ou 60 minutos.

Se uma atualização falhar, os dados anteriores continuam no globo, e a mensagem de erro aparece ao lado do nome. Você pode mostrar ou ocultar um dado ligado pela caixinha, mudar o nome e o intervalo, ou removê-lo. Um projeto aceita até 50 dados ligados.

O arquivo do projeto guarda só o endereço, e não os dados. Se o endereço tiver uma chave de acesso, ela também fica guardada. Veja **Privacidade e segurança**.

## Exportar e salvar imagem

### Salvar imagem

Clique em **Salvar imagem** na barra de ferramentas, ou vá em **Arquivo > Exportar imagem…**. O programa salva um PNG com o que aparece no globo, sem o painel lateral. Embaixo da imagem, são escritas as fontes dos mapas visíveis e do relevo.

### Exportar lugares

Vá em **Arquivo > Exportar lugares em KML…** ou **Exportar lugares em KMZ…**. O arquivo leva os lugares com as pastas, o nome, a descrição, a cor, os atributos e a altura dos prédios. Os mapas não entram na exportação.

Os dados ligados entram como links para o endereço deles. Se algum desses endereços tiver uma chave de acesso, o programa avisa antes de gravar. Veja **Privacidade e segurança**.

## Configurações

Abra as configurações pela tela inicial, no botão **Configurações**, ou dentro de um projeto, no botão **Programa** da barra de ferramentas ou em **Ferramentas > Configurações do programa…**. As configurações valem para todos os projetos. A janela tem o mesmo formato da Documentação: o índice das seções fica à esquerda, o texto à direita, e o botão **Fechar** fica no alto. As mudanças valem na hora, por isso a janela não tem botão **Concluir**. As seções aparecem nesta ordem:

- **Aparência**: Igual ao sistema, Claro ou Escuro. Logo abaixo, **Tamanho da fonte**: Pequena, Normal, Grande ou Muito grande. O tamanho vale para todas as telas, inclusive as janelas, e fica salvo.
- **Formatos**: como coordenadas e endereços são copiados e mostrados. Veja **Formatos**.
- **Atalhos de teclado**: a lista de atalhos, que podem ser trocados. Veja **Atalhos de teclado**.
- **Novos projetos**: as unidades e o formato de coordenadas que vêm marcados ao criar um projeto.
- **Página inicial**: **Mostrar uma frase ao abrir**. A frase vem do Wikiquote. Se não houver internet, aparece uma frase do próprio programa.
- **Atualizações**: **Procurar ao abrir o programa**, que vem ligado, e o botão **Procurar atualizações**. Veja **Atualizações**.

## Formatos

Em **Configurações do programa**, na seção **Formatos**, você escolhe como o programa copia coordenadas e endereços e como mostra os números na tela. As escolhas valem para todos os projetos.

### Coordenadas ao copiar

É o formato usado pelo **Copiar coordenadas** do menu do botão direito:

- **Graus decimais com ponto**: `-41.823100, 21.999200`. É o padrão.
- **Graus decimais com vírgula**: `-41,823100 21,999200`.
- **Graus, minutos e segundos**: graus, minutos e segundos de arco, com as letras N ou S para latitude e L ou O para longitude.
- **Graus e minutos decimais**: graus inteiros e minutos com casas decimais.
- **Como na barra de baixo**: usa o formato que aparece na barra de baixo, escolhido no projeto em **Coordenadas**.

### Separador decimal na tela

Escolha entre **Vírgula (12,5)**, que é o padrão, e **Ponto (12.5)**. A escolha vale para a tela inteira: coordenadas, altura, distância e área. Com o ponto, o milhar aparece com vírgula, como em `1,250.5`. Com a vírgula, o milhar aparece com ponto, como em `1.250,5`. Ao copiar, esta opção muda só os formatos **Graus, minutos e segundos**, **Graus e minutos decimais** e **Como na barra de baixo**. Os formatos **Graus decimais com ponto** e **Graus decimais com vírgula** não mudam.

### Endereço ao copiar

**Copiar endereço**, no menu do botão direito, procura o endereço do ponto no Nominatim, o serviço de busca de endereços do OpenStreetMap. O resultado é aproximado: é o endereço mais próximo que o serviço conhece, e pode não ser exatamente o do ponto. Escolha a forma:

- **Curto** (padrão): rua e número, bairro, cidade, estado e CEP. Exemplo: `Avenida Paulista, 1578, Morro dos Ingleses, São Paulo - SP, 01310-200`.
- **Completo**: o endereço inteiro que o serviço devolve, com todos os detalhes que ele tiver.

### Copiar em outro formato

No menu do botão direito, **Copiar em outro formato…** lista as coordenadas do ponto clicado nos formatos acima. Cada opção mostra um exemplo. O endereço não entra nessa lista: ele é escolhido em **Endereço ao copiar**, nas configurações. A escolha de formato vale só para aquela vez. A configuração não muda.

## Atalhos de teclado

Os atalhos ficam em **Configurações do programa**, na seção **Atalhos de teclado**, sob **Ver e trocar atalhos**. Para trocar, clique no atalho e aperte a nova combinação. **Esc** cancela. Cada linha tem o botão **↺**, que volta aquele atalho ao padrão. O botão **Restaurar todos os atalhos** volta todos de uma vez.

| Ação | Atalho padrão |
|---|---|
| Salvar agora | Ctrl+S |
| Novo marcador | Ctrl+M |
| Novo caminho | Ctrl+L |
| Novo polígono | Ctrl+G |
| Medir distância e área | Ctrl+D |
| Buscar lugar | Ctrl+F |
| Adicionar dados | Ctrl+O |
| Painel lateral | Ctrl+B |
| Norte para cima | Ctrl+Shift+N |
| Inclinar ou ver de cima | Ctrl+I |
| Aproximar | Ctrl+Mais |
| Afastar | Ctrl+Menos |
| Configurações do programa | Ctrl+Vírgula |
| Marcar todos os lugares | Ctrl+Shift+A |
| Desmarcar todos os lugares | Ctrl+Shift+D |
| Abrir todas as pastas | Ctrl+Shift+E |
| Fechar todas as pastas | Ctrl+Shift+R |
| Documentação | F1 |

Regras:

- Um atalho não dispara enquanto você digita em um campo, nem com uma janela aberta, nem dentro de um menu. A exceção é **Salvar agora**: ele funciona mesmo com o cursor em um campo ou com uma janela aberta, desde que o atalho use Ctrl ou Alt. A tecla **F1** abre a Documentação mesmo com o cursor em um campo, mas não com outra janela aberta.
- Se a combinação já é usada por outra ação, o programa recusa e mostra o nome da ação que a usa. Troque antes aquele atalho, ou escolha outra combinação.
- Algumas combinações são recusadas porque são do sistema ou dos campos de texto. Exemplos: Tab, Esc, Enter, Backspace, Delete, as setas, Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+A, Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, Shift+F10 e Alt+F4. Combinações com Ctrl+Alt também são recusadas, porque esse conjunto é usado para digitar símbolos.
- Enquanto desenha, **Enter** conclui, **Esc** cancela e **Backspace** apaga o último ponto. Essas três teclas são fixas. As teclas do globo (setas, + e −, PageUp, PageDown, Shift+F10) e o desfazer e refazer (Ctrl+Z e Ctrl+Y) também são fixas; veja **Desfazer e refazer**. Nos menus, as setas andam pelas opções, e **Esc** fecha o menu ou a janela.

O globo também se move pelo teclado, como descrito em **Navegar no globo**. Norte, inclinar, aproximar e afastar têm atalho e podem ser trocados.

## Desfazer e refazer

**Ctrl+Z** desfaz a última mudança, e **Ctrl+Y** ou **Ctrl+Shift+Z** refaz. São até 100 passos, só nesta sessão do projeto: ao fechar o projeto, o histórico some. Há também um limite de memória: em projetos muito grandes, podem caber menos de 100 passos. A posição da câmera não entra no desfazer. O menu **Editar** mostra os mesmos comandos, com o nome da ação que será desfeita.

Em um campo de texto, Ctrl+Z e Ctrl+Y valem para o texto. Durante um desenho, Ctrl+Z tira o último ponto. No menu **Editar**, esse item aparece como **Desfazer: último ponto**. Com uma ferramenta de desenho ligada, desfazer só tira pontos e nunca mexe no projeto. Com uma janela aberta, o desfazer não muda nada por baixo dela.

## Menu do botão direito

Clique com o **botão direito** sobre o globo, sem arrastar, para abrir uma lista de ações para aquele ponto:

- **Criar marcador aqui**: cria um marcador no ponto.
- **Copiar coordenadas**: copia as coordenadas do ponto, no formato escolhido em **Formatos**.
- **Copiar em outro formato…**: lista as coordenadas do ponto em outros formatos. A escolha vale só para aquela vez.
- **Copiar endereço**: busca o endereço do ponto no OpenStreetMap, pelo serviço Nominatim, e copia o resultado. Precisa de internet, e o serviço tem limite de uso. A busca envia as coordenadas daquele ponto. Se não houver internet ou resultado, aparece uma mensagem.
- **Medir a partir daqui**: começa uma medição nesse ponto.
- **Centralizar aqui**: move a vista para o ponto.

Algumas regras:

- O menu não abre enquanto você desenha ou mede. Também não abre quando o clique é no céu, fora do globo.
- Se o clique for sobre um marcador, as coordenadas e o endereço são os do marcador.
- Se o clique for sobre um lugar seu, a lista também traz **Editar**, **Ocultar** e **Remover**. Em um dado ligado a um endereço, a lista não oferece **Editar**, **Ocultar** nem **Remover**, porque esses dados não podem ser editados aqui.
- Se a busca do endereço demorar, ou o computador não conseguir copiar sozinho, o aviso traz um botão **Copiar**.
- Enquanto aparece **Procurando o endereço…**, o botão **Fechar** desiste da busca.
- O menu fecha quando a vista se move.

Arrastar com o botão direito continua dando zoom.

## Ajuda

No menu **Ajuda** estão estas opções:

- **Documentação**: abre esta ajuda dentro do programa, com índice e busca. Funciona sem internet. Também abre pela tecla **F1**, que pode ser trocada.
- **Mapas de satélite para importar**: abre no navegador o guia de mapas.
- **Página do projeto**: abre no navegador a página do GloboLivre.
- **Relatar um problema**: abre no navegador o formulário do projeto, no Google Forms, com a versão do programa já preenchida. Não é preciso entrar em uma conta. O formulário pode pedir um e-mail para resposta.

A Documentação abre dentro do programa, e os outros itens abrem no navegador.

Na janela da Documentação, o índice fica à esquerda e o texto à direita. O campo de busca procura em todo o texto. Clique em um resultado para ver o trecho, ou aperte **Enter** para ir ao primeiro. **Esc** fecha a janela. Quando um texto diz **Veja** seguido de um nome em negrito, esse nome é um botão que leva à seção correspondente.

## Privacidade e segurança

O projeto fica no lugar do computador que você escolheu. O programa não envia o projeto para nenhum serviço. O que sai do computador são os pedidos listados abaixo. Alguns saem sozinhos, ao abrir o programa, sem você escolher nada: o primeiro item trata disso.

### O que sai do computador

- **Tela inicial**: as miniaturas dos mapas prontos são desenhos que vêm no programa, e não são baixadas de nenhum servidor de mapas. Também saem sozinhas a frase da tela inicial e a procura de atualizações, se essas opções estiverem ligadas.
- **Catálogo de mapas**: a lista de mapas é baixada do NextGIS QMS (qms.nextgis.com) quando você abre a seção **Catálogo na internet**, e nunca antes. Só ao apertar **Buscar** ou Enter, em qualquer seção da janela, o texto digitado vai para o mesmo serviço. Ao escolher um mapa da lista, os dados dele são pedidos ao catálogo. Se for um serviço WMS, o programa também pede ao servidor do mapa a lista de camadas. Ao colar o endereço de um mapa comum, o servidor só é contatado depois que você adiciona o mapa.
- **Mapas**: os servidores de cada mapa que você escolheu, inclusive os adicionados pelo catálogo e pelos favoritos, recebem os pedidos das imagens. Entre os mapas prontos, estão o satélite da NASA, o OpenStreetMap e o OpenTopoMap. Escolher um mapa do catálogo também consulta o nome do servidor dele no DNS, o serviço que converte nomes em endereços de rede. Como em qualquer site, eles veem o endereço de rede do seu computador. Em um serviço WMS, a lista de mapas é pedida ao servidor ao clicar em **Ver mapas do serviço**, e as imagens são pedidas quando o mapa aparece no globo.
- **Relevo**: quando o relevo está ligado, o programa baixa os dados de altura do Terrain Tiles, hospedado pela Amazon.
- **Busca por nome**: o texto digitado vai para o Nominatim, um serviço de busca de nomes e endereços do OpenStreetMap. Só as coordenadas em um dos formatos aceitos, listados em **Buscar**, não saem do computador. Qualquer outro texto, inclusive um CEP, sai para a busca de lugares. Um texto só com números que não é coordenada não sai.
- **Copiar endereço**, no menu do botão direito: as coordenadas do ponto vão para o Nominatim, do OpenStreetMap, só quando você escolhe essa opção.
- **Frase da tela inicial**: o programa pede uma página do Wikiquote (pt.wikiquote.org), no máximo uma vez por semana para cada autor. Para desligar, use a opção **Mostrar uma frase ao abrir**, nas configurações.
- **Atualizações**: na versão pelo código, o programa consulta o repositório de onde a pasta foi baixada. Na versão instalada, ao abrir (se a opção estiver ligada), o programa só consulta `api.github.com` para ver se há versão nova. O instalador de `github.com` é baixado apenas quando você clica em **Baixar e reiniciar**.
- **Dados ligados e links de KML**: o programa acessa os endereços que você informou e os links que vêm dentro dos arquivos.
- **Relatar um problema**: ao abrir o formulário, o navegador faz o pedido ao Google como em qualquer página: o Google recebe o endereço de rede do seu computador e os dados do navegador. A versão do programa vai junto, no endereço do formulário. Nenhum outro dado do programa é enviado antes de você responder.
- **Menu Ajuda**: os itens do navegador (guia de mapas, página do projeto e relatar um problema) abrem páginas no navegador, e só quando você clica. A Documentação abre dentro do programa, sem internet.


### Rede local

Endereços como `192.168.0.10`, `10.0.0.5` ou `localhost` apontam para aparelhos da sua rede, como um computador, um roteador ou um servidor da casa ou do trabalho. Esses são os endereços da rede local.

Se você abrir um projeto que traz esses endereços, sem ter sido você quem o criou, o programa pergunta antes de acessar a rede. Você pode escolher:

- **Cancelar**: volta à tela inicial.
- **Abrir sem acessar**: abre o projeto, mas o que depende desses endereços fica de fora. Nada é apagado. Essa é a opção padrão.
- **Permitir**: o programa acessa esses endereços para este projeto.

Enquanto um endereço não é permitido, os mapas e dados que dependem dele aparecem como **Bloqueado: rede local**. Isso vale também para nomes públicos que levam à rede local.

Depois de aberto, um mapa ou um dado ligado pode tentar chegar à rede local por outro caminho, como um redirecionamento. Nesse caso, o programa pergunta se você quer **Bloquear** ou **Permitir**. O padrão é **Bloquear**. Depois de 3 perguntas no mesmo projeto aberto, os novos endereços são bloqueados sem perguntar. Dados ligados são conferidos a cada atualização.

**Permitir** fica guardado neste computador, só para aquele servidor e porta e só para aquele projeto, e não vai dentro do arquivo `.globolivre`. **Bloquear** vale até você fechar o projeto. **Abrir sem acessar** vale só para aquela vez.

Há limites que restam. O destino de um nome pode mudar logo depois da conferência. Com proxy (um intermediário de rede), a conferência pode não valer. Se a conferência demora, o programa espera até 30 segundos; se falha, tenta de novo por cerca de 8 segundos. Sem internet, ou sem resposta a tempo, as imagens daquele mapa não aparecem, e mover o globo tenta de novo. Um dado ligado cujo nome passe a apontar para a rede local depois de adicionado também faz o programa perguntar. Por isso, abra projetos só de pessoas em quem você confia.

### Links com senha ou chave

Alguns links levam uma senha ou uma chave de acesso. Isso acontece de duas formas: usuário e senha escritos no próprio endereço, como `https://usuario:senha@...`, ou um parâmetro com nome como `key`, `token`, `senha` ou `chave`. Quando isso acontece:

- Ao digitar o endereço, o programa avisa que a senha ou a chave fica guardada no arquivo do projeto.
- Na tela, a senha ou a chave aparece escondida, como `•••`.
- O arquivo `.globolivre` guarda o endereço completo, com a senha ou a chave. Quem receber o arquivo também poderá usar essa chave. Um mapa com chave no endereço também fica guardado inteiro no arquivo.
- Ao exportar um KML ou KMZ com esses links, o programa pergunta: **Cancelar**, **Exportar assim mesmo** ou **Exportar sem esses links**. A opção padrão é **Exportar sem esses links**. Escolher essa opção não muda o projeto.

O aviso cobre os links. Uma chave escrita no texto de uma descrição de lugar ainda não é avisada. Antes de enviar um projeto ou um arquivo exportado para outra pessoa, confira se há chaves nele.

### Onde ficam as configurações

Configurações, lista de recentes, permissões da rede local e favoritos de mapas ficam na pasta de dados do próprio programa, e não dentro dos projetos. Os favoritos ficam no arquivo `favoritos.json`. Se esse arquivo estiver estragado, o programa guarda uma cópia dele com o nome `favoritos.json.<número>.copia`, na mesma pasta. Essas cópias podem ser apagadas. No Windows, essa pasta costuma ser `AppData\Roaming\GloboLivre`.

## Atualizações

### Procurar e atualizar

Em **Configurações > Atualizações**, clique em **Procurar atualizações**. Ao lado do botão aparece o texto **Versão atual:** seguido do número do programa. Se houver uma versão nova, aparece a lista do que mudou. O botão **Baixar e reiniciar** atualiza o programa e o abre de novo.

Na versão pelo código, esse jeito de atualizar funciona para cópias baixadas pelo Git. Se a pasta do programa veio de um arquivo ZIP, o programa avisa que não dá para atualizar por ali.

Na versão instalada, a atualização é feita pelo próprio programa. Se houver versão nova, o botão **Baixar e reiniciar** baixa o instalador de `github.com`, confere o tamanho e a soma SHA-256 publicada pelo GitHub, e só então instala. O programa fecha, instala e abre de novo. Se alguma conferência falhar, nada é instalado. Antes de baixar, o programa pede cerca de 1,2 GB livre no disco, e confere o arquivo de novo antes de executá-lo. Se o Windows ou o antivírus bloquear o instalador, o programa avisa e a versão atual continua. **Voltar** cancela a atualização.

Essa conferência garante que o arquivo é o que foi publicado. Ela não protege contra alguém que invada a conta do projeto no GitHub e publique um arquivo falso com a soma certa.

Na versão pelo código, o programa só avança para a versão nova. Ele não apaga nem mistura o que você mudou no código. Se houver mudanças suas que ainda não foram gravadas no Git, ele pede para guardá-las antes de atualizar.

Se a opção **Procurar ao abrir o programa** estiver ligada, o programa faz essa consulta sozinho ao abrir. Para desligar, desmarque a opção.

## Problemas comuns

- **Não foi possível salvar**: clique em **Tentar de novo**. Confira se a pasta do projeto está acessível e se há espaço no disco. Não feche o programa enquanto o aviso estiver aparecendo.
- **Arquivo não encontrado**, na lista de recentes: o projeto foi movido ou apagado. Procure o arquivo. Se ele não existe mais, tire o item da lista com **×**.
- **O arquivo não é um projeto do GloboLivre** ou **O arquivo está danificado**: o arquivo foi alterado ou não foi criado pelo programa.
- **Este projeto foi feito em uma versão mais nova do GloboLivre**: atualize o programa antes de abrir o projeto.
- **O projeto passaria de 200 MB**: o programa não grava, para o projeto continuar podendo ser aberto. Remova dados ou mantenha-os ligados ao endereço de origem.
- **O arquivo não diz em que sistema de coordenadas está**: escolha o sistema na lista ou digite o número EPSG. Veja **Sistema de coordenadas, de forma simples**.
- **Nenhum lugar foi encontrado nesses dados**: o arquivo pode estar vazio ou ter um formato que o programa ainda não lê.
- **Não mostrado**, no aviso: o texto diz o que ficou de fora da leitura.
- **Um arquivo `.tab` não é lido**: exporte do MapInfo no formato MIF. Veja **O que ainda não abre**.
- **O GeoPackage está aberto em outro programa**: feche o outro programa e tente de novo.
- **O arquivo passa de 100 MB** ou **A leitura passou de 5 minutos**: divida o arquivo em partes menores.
- **Os lugares aparecem no lugar errado**: quase sempre o sistema de coordenadas está errado. Confira em qual sistema o arquivo está.
- **Este mapa não tem mais detalhe**: afaste a vista ou adicione um mapa de maior resolução.
- **Parte deste mapa não carregou**: falta de internet ou o servidor do mapa está fora. Tente de novo mais tarde.
- **Nenhuma camada deste serviço pode ser mostrada no globo**: o serviço não oferece o sistema EPSG:3857. Veja **Serviço WMS**.
- **A imagem fica borrada em lugares altos**: com o relevo ligado, a altitude conta desde o nível do mar. Afaste a vista um pouco, ou use a barra de baixo para conferir a altitude da câmera.
- **O endereço não respondeu como um serviço WMS**: confira se o endereço está certo e se ele é de um serviço de mapas.
- **Sem internet**: os mapas, o relevo e a busca por nome precisam da internet. Ainda não é possível usar o programa com mapas guardados no computador. Buscar por coordenadas continua funcionando.
- **A busca não respondeu** ou **Nada encontrado**: confira a conexão, ou tente outro nome.
- **Não consigo atualizar**: a mensagem **Esta cópia não veio do Git** indica que a pasta do programa não foi baixada pelo Git. Veja **Atualizações**.
- **Bloqueado: rede local**: o mapa ou o dado ligado usa um endereço da sua rede. Veja **Rede local**.
- **Um dado ligado mostra erro**: o conteúdo anterior continua no globo. Tente **Atualizar**.
- **A tela do GloboLivre parou de funcionar**: o programa volta à tela inicial e avisa. O que já foi salvo continua no arquivo do projeto.
