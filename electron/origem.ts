export const ORIGEM = 'app://local';
/** Só a própria tela do programa pode falar com o processo principal. */
export const origemPermitida = (url: string | undefined) => !!url && url.startsWith(`${ORIGEM}/`);
