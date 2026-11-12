# Como subir o MedCare no GitHub

## 1. Criar o repositório local

Abra o terminal nesta pasta e execute:

```powershell
git init
git branch -M main
corepack pnpm install
corepack pnpm run typecheck
corepack pnpm test
git add package.json pnpm-lock.yaml app.json tsconfig.json .gitignore .env.example App.tsx src supabase tests README.md GITHUB.md
git commit -m "feat: implementa MedCare com autenticacao e rotina de medicamentos"
```

## 2. Criar o repositório remoto

No GitHub, clique em **New repository**, use o nome `medcare-app`, deixe sem README e copie a URL HTTPS. Depois:

```powershell
git remote add origin https://github.com/SEU-USUARIO/medcare-app.git
git push -u origin main
```

## 3. Rotina para cada nova etapa

```powershell
git status
git add caminho/do/arquivo
corepack pnpm run typecheck
corepack pnpm test
git commit -m "tipo: descrição curta da mudança"
git push
```

Use `feat` para funcionalidade, `fix` para correção, `docs` para documentação, `test` para testes e `chore` para configuração. Nunca envie o arquivo `.env`, senhas, tokens ou chaves privadas.

## 4. Arquivos que não devem subir

Confira se estes itens aparecem como ignorados pelo Git:

```powershell
node_modules/
.expo/
.pnpm-store/
.env
```
