# Build brief (read fully before writing code)

Product: **Keystone**, a mastery-based math intervention workspace (grades 5-7). Product requirements are kept outside this repo.
Use original branding and content. Never copy another product's names, copy or visuals. All sample data is synthetic.

## Stack
Next.js 16 App Router (read `node_modules/next/dist/docs/app/` when unsure: `params`/`searchParams` are Promises,
`middleware` is now `proxy`), React 19, TypeScript strict, Tailwind 4, Untitled UI React components
(react-aria-components + `@untitledui/icons`), Zod 4, Drizzle (Postgres), Vitest.

## Non-negotiable UI rules
- **Untitled UI only.** Use components in `src/components/{base,application,foundations}`. Read a component before using it.
  Do not restyle them into something else; do not add other UI libraries.
- **No drop shadows anywhere.** No `shadow-*`, `drop-shadow-*`, `box-shadow`. Separate surfaces with `ring-1 ring-secondary ring-inset` or borders.
  `npm run check:flat` enforces it. No gradients or decorative blobs either.
- Use semantic theme classes (`text-primary`, `text-tertiary`, `bg-primary`, `bg-secondary`, `border-secondary`, `bg-brand-solid`...), never raw hex.
- Shared building blocks: `components/ui/{card,states,overlay}.tsx`, `components/shell/{app-shell,page-header,logo}.tsx`,
  `lib/{api,use-query,format}.ts`. Reuse them.
- WCAG 2.2 AA: labelled controls, keyboard operable, visible focus, never color-only status, `role="status"`/`role="alert"` for async feedback.
- Mobile to desktop, no horizontal page scroll (wide tables scroll inside their card).
- Every screen has loading, empty, error and denied states. Every button and link does something real; no dead `#` links,
  no "coming soon", no lorem ipsum, no hardcoded data in screens.
- Plain, specific UI copy. No marketing fluff, no invented claims or testimonials.

## Architecture
- `src/domain/enums.ts`, `contracts.ts`, `curriculum.ts` are the **frozen contract**. UI talks to the backend only through `src/lib/api.ts`.
  The mock backend (`src/server` + `src/app/api`) is replaceable by a real one with the same HTTP shapes.
- UI screens are client components fetching with `useQuery` (`src/lib/use-query.ts`). Server `page.tsx` files stay thin
  (unwrap params, set `metadata`) and render a feature component from `src/features/<area>/`.
- If the contract truly lacks something, you may make an **additive** change to `contracts.ts`/`api.ts`, and you must report it.
  Never rename or remove existing fields.

## Routes
Public: `/`, `/sign-in`, `/demo`, `/practice`, `/practice/[slug]`, `/contact`, `/privacy`, `/accessibility`
Student: `/learn`, `/learn/sessions/[id]`, `/learn/progress`
Teacher: `/teacher`, `/teacher/classes/[classId]`, `.../students/[studentId]`, `.../assign`, `.../groups`, `.../reports`, `.../reports/learner/[studentId]`
Admin: `/admin`, `/admin/rosters`, `/admin/people`, `/admin/data-requests`, `/admin/audit`
Curriculum staff: `/curriculum`, `/curriculum/skills/[skillId]`
Safety staff: `/safety`

## Working rules (other agents are editing this repo at the same time)
- Write only inside the paths assigned to you. Do not touch anything else.
- Do not install packages, run `next dev`/`next build`, or run any git command. The coordinator does integration.
- Verify with `npx tsc --noEmit` (ignore errors in files you don't own), `npx eslint <your paths>`, `npm run check:flat`,
  and Vitest for your own tests if you write any.
- Finish completely. Report: files created, anything left undone, contract changes, assumptions.
