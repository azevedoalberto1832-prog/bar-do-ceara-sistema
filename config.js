/* ============================================================
   Configuração do Bar do Ceará
   ------------------------------------------------------------
   Para a demonstração REAL entre dois celulares (cliente pede
   num aparelho, pedido cai no painel da dona em outro):

   1. Crie um projeto gratuito em https://supabase.com
   2. No painel do Supabase, abra "SQL Editor", cole o conteúdo
      de supabase-schema.sql e clique em "Run"
   3. Em "Project Settings > API", copie a "Project URL" e a
      chave "anon public" e cole nos dois campos abaixo
   4. Publique de novo (Vercel) e pronto

   Sem preencher, o sistema continua funcionando local, num
   aparelho só, como na primeira demonstração.

   A chave "anon" é pública por natureza (vai no navegador);
   quem protege os dados são as políticas RLS do banco. As do
   supabase-schema.sql são permissivas SÓ para demonstração.
   ============================================================ */
window.BAR_CEARA_CONFIG = {
  SUPABASE_URL: "",        // ex.: "https://abcdefgh.supabase.co"
  SUPABASE_ANON_KEY: "",   // chave "anon public" do projeto

  // ID da loja no Supabase (tabela lojas), depois de criar a loja.
  // Necessário para o pedido do cliente cair na loja certa.
  LOJA_ID: "",

  // PINs SÓ da demonstração local (sem Supabase), para mostrar a
  // diferença entre proprietária e funcionário na visita.
  // PIN demo NÃO é segurança: com Supabase preenchido, o login
  // passa a ser email/senha e estes PINs são desativados.
  DEMO_PIN_PROPRIETARIA: "1234",
  DEMO_PIN_FUNCIONARIO: "1111",

  LOJA_NOME: "Bar do Ceará",
  // Número oficial da loja (dúvidas, reclamações, fiado).
  // Entra na mensagem de confirmação enviada ao cliente.
  LOJA_WHATSAPP_OFICIAL: "", // ex.: "(34) 99999-0000"
  PREVISAO_ENTREGA: "30–45 min",
};
