// Uma conta com o e-mail já confirmado e uma sessão aberta. O cadastro sozinho
// não abre sessão.
import { eq } from "drizzle-orm";
import { db } from "@/db/cliente";
import { auth } from "@/modulos/identidade/auth";
import { user } from "@/modulos/identidade/schema";

export async function criarContaConfirmada(email: string, senha: string) {
  const { user: criada } = await auth.api.signUpEmail({
    body: { name: "Pessoa de teste", email, password: senha },
  });
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, criada.id));
  const { headers } = await auth.api.signInEmail({
    body: { email, password: senha },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { id: criada.id, cookie };
}
