// Abre a sessão de quem acabou de provar a posse do e-mail (ou, na conta de
// CPF, a senha), pela própria biblioteca (criação da sessão e cookie
// assinado). É um endpoint só de servidor: não há rota HTTP para ele, e só as
// nossas ações o chamam.
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

export function sessaoSemSenha() {
  return {
    id: "sessao-sem-senha",
    endpoints: {
      abrirSessaoConfirmada: createAuthEndpoint.serverOnly(
        { method: "POST", body: z.object({ usuarioId: z.string() }) },
        async (ctx) => {
          const adaptador = ctx.context.internalAdapter;
          const user = await adaptador.findUserById(ctx.body.usuarioId);
          // Só conta já confirmada, ou de CPF, cuja senha quem chama acabou de
          // conferir. O super admin sempre entra com a senha.
          const extra = user as {
            superAdmin?: boolean;
            tipoConta?: string;
          } | null;
          const vale = user?.emailVerified || extra?.tipoConta === "cpf";
          if (!user || !vale || extra?.superAdmin) {
            throw new APIError("FORBIDDEN");
          }
          const session = await adaptador.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ token: session.token });
        },
      ),
    },
  };
}
