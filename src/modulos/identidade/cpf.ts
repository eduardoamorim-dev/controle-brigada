/** Só os dígitos do que foi digitado. */
export function limparCpf(valor: string): string {
  return valor.replace(/\D/g, "");
}

function digitoVerificador(digitos: string): number {
  const pesoInicial = digitos.length + 1;
  let soma = 0;
  for (let i = 0; i < digitos.length; i++) {
    soma += Number(digitos[i]) * (pesoInicial - i);
  }
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

/** Confere os dois dígitos verificadores. Aceita com ou sem pontuação. */
export function cpfValido(valor: string): boolean {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11) return false;
  // 000.000.000-00, 111.111.111-11 etc. passam na conta mas não existem.
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  return (
    digitoVerificador(cpf.slice(0, 9)) === Number(cpf[9]) &&
    digitoVerificador(cpf.slice(0, 10)) === Number(cpf[10])
  );
}

/** 123.456.789-09 */
export function formatarCpf(valor: string): string {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11) return valor;
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}

/** ***.456.789-** — o formato usado em listas e telas. */
export function mascararCpf(valor: string): string {
  const cpf = limparCpf(valor);
  if (cpf.length !== 11) return "***";
  return `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;
}

/** O que foi digitado no campo de entrada parece um e-mail? */
export function pareceEmail(valor: string): boolean {
  return valor.includes("@");
}
