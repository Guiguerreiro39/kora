# Changelog

## [0.1.13](https://github.com/Guiguerreiro39/kora/compare/web-v0.1.12...web-v0.1.13) (2026-12-24)


### Features

* **flow-studio,web:** add Kora Flow Studio and pure Step Note autosave model ([cd63ce3](https://github.com/Guiguerreiro39/kora/commit/cd63ce3b46ffb4f6228e5e391fd1c5fc10ae1cae))
* **flow-studio:** add interactive simulation, local ACP/MCP architect, TDD kit, and TLC cross-check ([699dff3](https://github.com/Guiguerreiro39/kora/commit/699dff3c25750328d30d0d5178f9045cea506c60))
* **flow-studio:** add plain-English state, action & invariant descriptions ([#213](https://github.com/Guiguerreiro39/kora/issues/213)) ([9ca8571](https://github.com/Guiguerreiro39/kora/commit/9ca857130abc0bada5174ade781cfd18dc5f4941))
* **flow-studio:** add Tier B NDJSON runtime trace validation and handoff polish ([#208](https://github.com/Guiguerreiro39/kora/issues/208)) ([0532dfc](https://github.com/Guiguerreiro39/kora/commit/0532dfca4548ed59888f9f630a6c15e1197fe52b))
* **flow-studio:** add Unified Trace & Play Deck and flagship views ([#200](https://github.com/Guiguerreiro39/kora/issues/200)) ([0eeae2b](https://github.com/Guiguerreiro39/kora/commit/0eeae2b02c7482b70d88a276db833751e96600f7))
* **flow-studio:** add VisB-lite Domain UI Preview cards and flagship previews ([#203](https://github.com/Guiguerreiro39/kora/issues/203)) ([ff15bbe](https://github.com/Guiguerreiro39/kora/commit/ff15bbe0e6c18b086de19677bf80314f65a6f40e))
* **flow-studio:** polish Architect Markdown, persistence, sidebar, and plain-English descriptions ([aa9484a](https://github.com/Guiguerreiro39/kora/commit/aa9484a0fd0f96b265e3d069b6e1f29c1608ade0))
* **web:** extract pure Step Note autosave state machine and tla-ts harness ([#191](https://github.com/Guiguerreiro39/kora/issues/191)) ([203cdfd](https://github.com/Guiguerreiro39/kora/commit/203cdfd4248b5a513068203f54cec3e837aca686))


### Bug Fixes

* **api,web:** resolve concurrency, quota, SSE abort, and cache races verified by TLA-ts ([e380331](https://github.com/Guiguerreiro39/kora/commit/e3803310a6a0018a4a687026176123164f464906))
* **api,web:** resolve concurrency, quota, SSE abort, and cache races verified by TLA-ts ([944f2dd](https://github.com/Guiguerreiro39/kora/commit/944f2dd19281f044c9d738b0c6c4776d10b6efea))
* **flow-studio,web:** fix web Biome formatting and CI ACP test isolation ([c20a25e](https://github.com/Guiguerreiro39/kora/commit/c20a25e7896ad331a28bc3a96794593bc3442ff7))
* **flow-studio,web:** sandbox view evaluation, harden API validation, and fix autosave cache revert ([d77696b](https://github.com/Guiguerreiro39/kora/commit/d77696b204d2b236b9cb3324a3184da8a9b0504e))

## [0.1.12](https://github.com/Guiguerreiro39/kora/compare/web-v0.1.11...web-v0.1.12) (2026-12-17)


### Features

* **api,web:** add Home Needs attention queue for Drafts, Quizzes, and Summaries ([e7330c9](https://github.com/Guiguerreiro39/kora/commit/e7330c91dffb9ee12ed952ae17c03d17354fa82e))
* **api,web:** add Home recent activity timeline with passed-quiz deduplication ([98cafd5](https://github.com/Guiguerreiro39/kora/commit/98cafd5b4ff03a213cad67f64185fc20cc518f69))
* **api,web:** add permanent authenticated Home foundation and navigation ([4f5a932](https://github.com/Guiguerreiro39/kora/commit/4f5a932a74facd26a0db324c2c0849407f5e6d8d))
* **api,web:** learner Home dashboard and starter topic removal ([d6484ad](https://github.com/Guiguerreiro39/kora/commit/d6484ad563fad43016ae821236a82c164ef999ee))
* **web:** add DraftingFrame primitive, app-canvas backdrop, AppShell chrome, and overlay framing ([e6eefce](https://github.com/Guiguerreiro39/kora/commit/e6eefced14d7681c782bdca8ea9102cb458a05ad))
* **web:** add zero-active-Path Home and remove starter topic chips ([f2cb142](https://github.com/Guiguerreiro39/kora/commit/f2cb142e37fb2342f1d36bcf7b7a120b7f5cdbd1))
* **web:** architectural drafting restyle across signed-in app ([661556b](https://github.com/Guiguerreiro39/kora/commit/661556b74ae445d26062a4a3475dc4d251a168d1))
* **web:** default Appearance to Dark with explicit 3-way persistence and Settings polish ([9cf2e01](https://github.com/Guiguerreiro39/kora/commit/9cf2e018d6455b8fe92ff8d46f9f5ce5d4cf75ef))
* **web:** restyle Learner Home active and zero-Path surfaces with DraftingFrame ([df90b89](https://github.com/Guiguerreiro39/kora/commit/df90b894a97e452d81e09854ac7ac8679828a0f1))
* **web:** restyle New Path Intake, Draft Path ledger, and Original Intake ([542910b](https://github.com/Guiguerreiro39/kora/commit/542910b2a2ebedeec2a01a325665aa581cb09cd9))
* **web:** restyle Path Today and branching Skill-Tree with DraftingFrame ([50ea1c4](https://github.com/Guiguerreiro39/kora/commit/50ea1c4c0e13385acc18f159e763cc8cf7a609af))
* **web:** restyle Step Workspace companion rail, Tutor turns, Badges, and Path Notes ([5a17402](https://github.com/Guiguerreiro39/kora/commit/5a174020676d77bccde31ca5df993f55693d279b))


### Bug Fixes

* **api,web:** resolve spec [#170](https://github.com/Guiguerreiro39/kora/issues/170) interrogate audit findings ([1f77867](https://github.com/Guiguerreiro39/kora/commit/1f77867fd8e3605bff41f3a494279f07e4d5c7f8))
* **web,api:** harden retro guardrails, SSE EOF handling, and agent docs ([7a5d0f1](https://github.com/Guiguerreiro39/kora/commit/7a5d0f189605dc156a92d20dc57cddd4137920b3))
* **web,api:** harden retro guardrails, SSE EOF handling, and agent docs ([f1d68a5](https://github.com/Guiguerreiro39/kora/commit/f1d68a5adcd4e77059991550700880d7bcbd1d25))
* **web:** resolve spec [#176](https://github.com/Guiguerreiro39/kora/issues/176) interrogate audit findings ([f9f6274](https://github.com/Guiguerreiro39/kora/commit/f9f6274e9d30e75f7f7f75c3fd9a5947d34ad76e))


### Documentation

* **web,e2e:** align DESIGN.md, verify-kora, and E2E with architectural restyle ([46b5c00](https://github.com/Guiguerreiro39/kora/commit/46b5c0090bcc89d8aa18e180929711f15d5a242d))

## [0.1.11](https://github.com/Guiguerreiro39/kora/compare/web-v0.1.10...web-v0.1.11) (2026-12-15)


### Features

* **web:** add architectural drafting highlight frame to hero headline ([95b55be](https://github.com/Guiguerreiro39/kora/commit/95b55bebef17df4f95b83c14890e86758df09812))
* **web:** lock landing page to dark mode with animated illustrations ([ba6e0ac](https://github.com/Guiguerreiro39/kora/commit/ba6e0acdc4e69f124cf8437db9927ac660fa7914))
* **web:** make landing page generic with atmospheric drafting hero and simplified demo ([a5bd4ec](https://github.com/Guiguerreiro39/kora/commit/a5bd4ecbafb7d55e566fa899302987642b5bf92c))
* **web:** redesign Kora landing page with interactive walkthrough and sandbox ([ebfe71a](https://github.com/Guiguerreiro39/kora/commit/ebfe71ac66db022b56e38abc42b5b411f5043f3e))
* **web:** redesign landing page with dark drafting canvas and branching Path hero ([d97caae](https://github.com/Guiguerreiro39/kora/commit/d97caae377e9231be61f00791acfc8dd10f08f55))
* **web:** replace hero illustration with animated branching Path simulation ([0ba1ea8](https://github.com/Guiguerreiro39/kora/commit/0ba1ea8b9ec375fb413873666ac8027ad403f2c7))
* **web:** replace hero underline with accent type and add scroll reveals and parallax ([a126c35](https://github.com/Guiguerreiro39/kora/commit/a126c35f319b0f642aa1b35124cf49804331c41d))
* **web:** style login and signup pages with dark drafting AuthShell ([2db2f19](https://github.com/Guiguerreiro39/kora/commit/2db2f1938443297358004861fb2ca96441caa46e))

## [0.1.10](https://github.com/Guiguerreiro39/kora/compare/web-v0.1.9...web-v0.1.10) (2026-12-15)


### Features

* complete Kora rebrand, brand kit, and public Landing page ([44f4f80](https://github.com/Guiguerreiro39/kora/commit/44f4f80ba420d0c7fb807e28259e904bb5d8d7b9))
* rebrand packages, containers, workflows, and docs to kora ([1450448](https://github.com/Guiguerreiro39/kora/commit/1450448b3e87d74b6d8ca9502c2471d0c25e5d2d))
* **verify:** rename verification skill to verify-kora with landing checks ([74cb0cb](https://github.com/Guiguerreiro39/kora/commit/74cb0cbad87f3ab03de3b7b0db9df729421cd1f3))
* **web:** add 4-topic workspace preview and editorial illustrations ([59dc5ee](https://github.com/Guiguerreiro39/kora/commit/59dc5ee93990c2d918edaf4faf68b4b4608f0284))
* **web:** add Kora brand asset kit, head metadata, and aligned Wordmark ([773f7a0](https://github.com/Guiguerreiro39/kora/commit/773f7a0907652732e3d3f95868678f287d11e14c))
* **web:** serve public Kora landing page at / with session branching ([c55ef5f](https://github.com/Guiguerreiro39/kora/commit/c55ef5f3e35d33a4ff4576c3ccc7c945c154917f))


### Bug Fixes

* **web,docs:** resolve spec [#158](https://github.com/Guiguerreiro39/kora/issues/158) interrogate findings ([5210008](https://github.com/Guiguerreiro39/kora/commit/521000803c6711e5d3c8279bc393a69dfafc839c))

## [0.1.9](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.8...web-v0.1.9) (2026-12-15)


### Features

* deep, scope-calibrated AI generations across Intake, Draft Paths, and study tools ([65d7430](https://github.com/Guiguerreiro39/security-path/commit/65d7430831d8554707a4469d92fc6a87acb12db4))
* **intakes:** add live blueprint and per-chapter generation progress ([4a31f83](https://github.com/Guiguerreiro39/security-path/commit/4a31f83408f84a8259e341e16572b97a04ffaeeb))
* **intakes:** add live draft path generation telemetry and brief recap ([9570f23](https://github.com/Guiguerreiro39/security-path/commit/9570f239d92e0c4ed7cad9961eb292414f63d3f7))
* **intakes:** add targeted Draft Path revisions, real progress UI, and depth chips ([d76aa22](https://github.com/Guiguerreiro39/security-path/commit/d76aa22cac02d501ed89d77ed81acf770bf5067f))
* **intakes:** enrich Intake Brief with horizon, depth, deep grilling, and live panel ([8b6f14f](https://github.com/Guiguerreiro39/security-path/commit/8b6f14f3e64e44d8fcd5dd6075e40b5575728fa3))
* polish workspace layouts, reading modals, and live draft path progress ([8abef9c](https://github.com/Guiguerreiro39/security-path/commit/8abef9c7c337cb7163004e386546ea8c19c37590))
* **quizzes:** upgrade Quizzes to 6-8 scenario questions calibrated to Intake Brief ([42fff60](https://github.com/Guiguerreiro39/security-path/commit/42fff60a09d5b8a3570f6edd779fc852f0a5b0e6))
* **web:** bottom-anchor clarify rail and clean up draft path header ([fc25204](https://github.com/Guiguerreiro39/security-path/commit/fc25204f9068381009adb6f0376782f4a326819e))
* **web:** lock step tutor and notes companion to viewport height ([c407f4e](https://github.com/Guiguerreiro39/security-path/commit/c407f4e6723290a630bc1000c3dae07b445fa137))
* **web:** move chapter summary into reading modal ([c1dd2d7](https://github.com/Guiguerreiro39/security-path/commit/c1dd2d76d24c144dcf9441fce92db85164b5de8a))
* **web:** move study guide into reading modal and expand step resources ([ca125bc](https://github.com/Guiguerreiro39/security-path/commit/ca125bc322a4ff9c328f25ab692966e43d703463))


### Bug Fixes

* **intakes,progress:** resolve spec [#147](https://github.com/Guiguerreiro39/security-path/issues/147) interrogate findings ([47ecf1c](https://github.com/Guiguerreiro39/security-path/commit/47ecf1c2ffcd30c69aee1e36d8e6d0867d5e8ee1))

## [0.1.8](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.7...web-v0.1.8) (2026-12-10)


### Features

* **intakes:** lock Clarify viewport and add Markdown smart scroll ([#134](https://github.com/Guiguerreiro39/security-path/issues/134)) ([5d590c0](https://github.com/Guiguerreiro39/security-path/commit/5d590c0e70a902836d717a1aa09a3785237f3226))
* **web:** compact icon-only Step Tutor composer and scroll containment ([#132](https://github.com/Guiguerreiro39/security-path/issues/132)) ([35ae65b](https://github.com/Guiguerreiro39/security-path/commit/35ae65b4553d6869478251e22a557b139476e975))
* **web:** lock branching path plan viewport and contain chapter inspectors ([00db9bf](https://github.com/Guiguerreiro39/security-path/commit/00db9bf384efffd7d15bec78720c35ce7d9490c5))
* **web:** surface all unfinished intakes under sidebar drafts ([cce7bac](https://github.com/Guiguerreiro39/security-path/commit/cce7bac6e4a0b6a2877b8fdf8b9f6d4720dc8800))
* **web:** tighten Path, Intake, Tutor, and Drafts ergonomics ([af0569f](https://github.com/Guiguerreiro39/security-path/commit/af0569f058a60be6a4a445034893f839474cc231))
* **web:** viewport-lock Original Intake transcript and details sheet ([c38da70](https://github.com/Guiguerreiro39/security-path/commit/c38da70827d81152dce287d2f6200b6bf538e19b))


### Bug Fixes

* **intakes:** reset scroll on intake switch and re-pin on container shrink ([41580e4](https://github.com/Guiguerreiro39/security-path/commit/41580e414a504cf2be5bfe4ef6e4261d324279f4))

## [0.1.7](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.6...web-v0.1.7) (2026-12-09)


### Features

* add branching paths DAG, skill-tree view, and Stage 3 preview ([4ada8ba](https://github.com/Guiguerreiro39/security-path/commit/4ada8ba6e7d1b108ed316ffaad0dd4e40f423210))
* **ai:** cut over to ai sdk v7, semantic model tiers, typed prompts, and intake_chat quota 60 ([723202a](https://github.com/Guiguerreiro39/security-path/commit/723202a2e4e3f632e5ece6f810b602ae3eef8bbb))
* branching paths with chapter prerequisite DAG, skill-tree view, and Stage 3 preview ([2eaa625](https://github.com/Guiguerreiro39/security-path/commit/2eaa6252668905637f29f130ebd4674c00885fe5))
* **intakes:** add conversational Intake Brief, explicit convergence, and two-step Draft Path synthesis ([a6bfe0b](https://github.com/Guiguerreiro39/security-path/commit/a6bfe0b47e7bb72283904b2b216e53e5feaa77de))
* **intakes:** add stage 2 adaptive scoping and chat-triggered generation ([0d6df40](https://github.com/Guiguerreiro39/security-path/commit/0d6df40eb253a82e59d2f374472e21438dbab413))
* **intakes:** persist intake brief, live right rail, and idempotent turn 1 opener ([d5b3304](https://github.com/Guiguerreiro39/security-path/commit/d5b33042baafbbf98a9491a64d03447cceb81fa5))
* **intakes:** support stage 3 Q&A, tool-triggered revisions, and direct quick chips ([2cdb1b4](https://github.com/Guiguerreiro39/security-path/commit/2cdb1b454564748af9888093e59ebd3187f155a8))
* **step-learning:** add on-demand Study Guides, Step Tutor, and Companion Rail ([b5462d4](https://github.com/Guiguerreiro39/security-path/commit/b5462d46aa20a6fdab71987c6bb7fc4305fffcad))
* **web:** add interactive study guide, companion tutor rail, and collapsible resources ([d3b88d3](https://github.com/Guiguerreiro39/security-path/commit/d3b88d3776ffddb39505493837cb5fc0fdebca17))


### Bug Fixes

* **intakes:** resolve interrogate audit findings for streaming, brief atomicity, and SSE recovery ([5f1e910](https://github.com/Guiguerreiro39/security-path/commit/5f1e910bd44c07b9d7bc842754895364d3cb61e7))

## [0.1.6](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.5...web-v0.1.6) (2026-12-05)


### Features

* migrate Kora from Fly.io and Turso to Coolify and PostgreSQL 17 ([89966d4](https://github.com/Guiguerreiro39/security-path/commit/89966d44e7926134a7963661c549b521b12cdc93))

## [0.1.5](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.4...web-v0.1.5) (2026-12-05)


### Features

* add bounded og:image extraction and resource preview rows ([6d5b0a6](https://github.com/Guiguerreiro39/security-path/commit/6d5b0a6fe31a8b77e5a07fbe9efca961c5d965e1))
* async Draft Path generation, interactive Resources, and two-column Intake layouts ([14b6241](https://github.com/Guiguerreiro39/security-path/commit/14b62419062a1ee2c7101f5cb8da7e58bb2038f7))
* **intakes:** add async Draft Path generation with retries, timeout recovery, and polling UX ([705884d](https://github.com/Guiguerreiro39/security-path/commit/705884d6f3e58d88403632ecd7fea3a5f0f6e43b))
* **intakes:** enqueue async Draft Path generation from chat and preserve Stage 3 draft ([9100686](https://github.com/Guiguerreiro39/security-path/commit/9100686e7a5aa18790396234c09d1f661ceaf598))
* merge ticket [#73](https://github.com/Guiguerreiro39/security-path/issues/73) (async Draft Path generation and polling UX) ([7f953f9](https://github.com/Guiguerreiro39/security-path/commit/7f953f9a0359b7eb57c2a6484c58fb36f9d555aa))
* merge ticket [#74](https://github.com/Guiguerreiro39/security-path/issues/74) (bounded og:image extraction and resource previews) ([fff8c3a](https://github.com/Guiguerreiro39/security-path/commit/fff8c3a67cbc8b9bc47b5404990e28ed27111f70))
* merge ticket [#75](https://github.com/Guiguerreiro39/security-path/issues/75) (async chat auto-generation and Stage 3 draft preservation) ([cc25a77](https://github.com/Guiguerreiro39/security-path/commit/cc25a77decae9867e70a2e358249c5bac1658b8e))
* merge ticket [#76](https://github.com/Guiguerreiro39/security-path/issues/76) (sidebar Draft Paths, Quick Switcher, and HUD notifications) ([7d6eea1](https://github.com/Guiguerreiro39/security-path/commit/7d6eea15b4f70e1ef50d4c6a2ffc74cd29965dc1))
* merge ticket [#78](https://github.com/Guiguerreiro39/security-path/issues/78) (click-to-load YouTube and Vimeo video players) ([bce916a](https://github.com/Guiguerreiro39/security-path/commit/bce916af7725d26a5378f9879644d4bbf4860056))
* merge ticket [#79](https://github.com/Guiguerreiro39/security-path/issues/79) (two-column Intake layouts) ([166ee1c](https://github.com/Guiguerreiro39/security-path/commit/166ee1c67a03965974e090aa7ba497838391a7d6))
* **progress:** add click-to-load YouTube and Vimeo video players on Step Workspace ([654b335](https://github.com/Guiguerreiro39/security-path/commit/654b33550eb86067a50ec3c5b4ee8922fe9329ab))
* **web:** adopt Today-style two-column layouts for Original Intake and Stage 2 Clarify ([26f19ed](https://github.com/Guiguerreiro39/security-path/commit/26f19ed42fd96f506b7472beddc4d32447fc2255))
* **web:** surface Draft Paths in shell, switcher, and off-screen HUD ([faa990f](https://github.com/Guiguerreiro39/security-path/commit/faa990f42ba9ad50d8f1ac30dc69ee4795cc322d))


### Bug Fixes

* **intakes,paths:** resolve interrogate race, recovery, and URL findings ([62a0af9](https://github.com/Guiguerreiro39/security-path/commit/62a0af9dc252ee2a05b843af65685a2e3c333864))
* **intakes:** restore active intakes query key import after merge ([6955518](https://github.com/Guiguerreiro39/security-path/commit/695551824a33ea0da98b16988015c0c962a1b269))
* merge /interrogate audit fixes for spec [#72](https://github.com/Guiguerreiro39/security-path/issues/72) ([5dbc88d](https://github.com/Guiguerreiro39/security-path/commit/5dbc88d71ca62db0e5c2b9cfd3ecd0cd0ed31b73))
* **web:** prevent 404 refetch of deleted Path before navigation unmounts ([e1012a1](https://github.com/Guiguerreiro39/security-path/commit/e1012a1f2a84ca3a87b8dd23c3d145706dd46ed5))

## [0.1.4](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.3...web-v0.1.4) (2026-12-05)


### Features

* add archived paths management in settings and path lifecycle actions ([5c46058](https://github.com/Guiguerreiro39/security-path/commit/5c46058933ad6fd151793fc17b478580dc3e2d9c))
* add db-backed multi-path foundation, rebuilt appsec seed, and path switcher ui ([0ba85c6](https://github.com/Guiguerreiro39/security-path/commit/0ba85c64aa2f7b8db121de675d3ae044c504ea16))
* add dedicated step workspace, sequential locking, skip override, and custom resources ([980b736](https://github.com/Guiguerreiro39/security-path/commit/980b736dc67a67b37d2a1562f046b08219eebd83))
* add intake chat, search-grounded draft path generation, start path, and ai quotas ([b6cc706](https://github.com/Guiguerreiro39/security-path/commit/b6cc7069f11aa0eb7e78d9d87705f3ba42388134))
* add learner-isolated path archive, unarchive, and delete endpoints ([d905096](https://github.com/Guiguerreiro39/security-path/commit/d905096a5222d22ab6fea56c2081a7c15f274cbc))
* add multi-user sign-up, invite-code gate, timezone settings, and Kora rebrand ([0f7b54a](https://github.com/Guiguerreiro39/security-path/commit/0f7b54a85abf08f871516a35bb5959c3bc080bcf))
* add on-demand streaming chapter summaries grounded in steps and notes ([9e72aee](https://github.com/Guiguerreiro39/security-path/commit/9e72aee6adcb7dc415fff95ed393976ab10e6791))
* add per-step markdown notes with auto-save and path notes roll-up ([b90f418](https://github.com/Guiguerreiro39/security-path/commit/b90f41887d194ba124e54ef6801dd696b60c0e29))
* add resumable intakes, discard draft, and draft path refinement ([1b029c4](https://github.com/Guiguerreiro39/security-path/commit/1b029c4a381cd25f8f4b3c649926b4b81c8e677e))
* add step quiz section with graded review, retake, and pass feedback ([413ba70](https://github.com/Guiguerreiro39/security-path/commit/413ba70149dd225f74b25848a62baa9a65510555))
* kora multi-user learning path platform ([8b9bc1d](https://github.com/Guiguerreiro39/security-path/commit/8b9bc1d39ec9b4092e4dfce62c65622faed35b9f))
* revamp intake clarify chat, draft path progression, and original intake ([4fdd11c](https://github.com/Guiguerreiro39/security-path/commit/4fdd11cb8f42dd6eaaa276740ed3b9a0cad4b22c))
* revamp today left column, preserve plan scroll, gate chapter summaries, add loaders ([b6f63f1](https://github.com/Guiguerreiro39/security-path/commit/b6f63f13595e3c076003e7ffc1d5e467d1880f0e))
* **web:** add 3-stage guided New Path Intake and collapsible Draft Path preview ([12c6e62](https://github.com/Guiguerreiro39/security-path/commit/12c6e622f902d177affdfcc513d82fbd7771af94))
* **web:** add animated loaders, fix markdown rendering and search focus ring ([6f864e4](https://github.com/Guiguerreiro39/security-path/commit/6f864e4e0e96c54d80eba77f036717af442ef444))
* **web:** add motion and overlay primitives, generalized hud, and appearance switcher ([396b159](https://github.com/Guiguerreiro39/security-path/commit/396b159fc07c2c21917d0107cfe23d8c5e8d75e8))
* **web:** add path plan disclosures, delayed skeletons, and guided empty states ([427f29a](https://github.com/Guiguerreiro39/security-path/commit/427f29a70e6fb2b660f0aad7b53b2bc4dc5d8cc1))
* **web:** add quick switcher, path actions menu with archive undo, and mobile chrome ([0d1e285](https://github.com/Guiguerreiro39/security-path/commit/0d1e285c9f73203b4fe44b7e40b9d8103cdb9c05))
* **web:** add searchable timezone combobox, settings skeletons, and auth form polish ([90504ef](https://github.com/Guiguerreiro39/security-path/commit/90504efed230ae169dc8c8be6044991f5dbf1cbb))
* **web:** focused step quiz runner sheet with shortcuts and resume ([56899c4](https://github.com/Guiguerreiro39/security-path/commit/56899c40b26fa4ddc2b91544cc05deae542f0a94))
* **web:** kora UX and interaction craft (spec [#61](https://github.com/Guiguerreiro39/security-path/issues/61)) ([9ffb272](https://github.com/Guiguerreiro39/security-path/commit/9ffb27271ab303a9bc6be2abc9e751b2b51cc8de))
* **web:** progressive step workspace with sticky breadcrumb, notes rail, and resource undo hud ([ac4276e](https://github.com/Guiguerreiro39/security-path/commit/ac4276e158b0e09e4b824f418e3477a8ff0ef941))
* **web:** unify step quiz, redesign resources, add notes accordions and loaders ([ec39402](https://github.com/Guiguerreiro39/security-path/commit/ec394028d11a18ddd95637b4a84f2ca4cbe848ad))


### Bug Fixes

* **web:** bound draft path viewport height and center realistic generating loader ([47fd760](https://github.com/Guiguerreiro39/security-path/commit/47fd7609edf2c2e9a85cb4c9615ab80bf3ff8b06))
* **web:** isolate caches, reset step state, sanitize links, and harden sse and autosave ([af079b8](https://github.com/Guiguerreiro39/security-path/commit/af079b88c682d1c0808c820ea761ba33cdf36138))
* **web:** resolve 9 interrogate code-review findings for spec [#61](https://github.com/Guiguerreiro39/security-path/issues/61) ([4059ac8](https://github.com/Guiguerreiro39/security-path/commit/4059ac8007de7c6d8daa1b2a85ce09e37c99f860))
* **web:** start original intake at top and stop splicing raw prompt in draft loader ([b9c8ec5](https://github.com/Guiguerreiro39/security-path/commit/b9c8ec5600c7cb3a082d64c2157f968aa8665428))

## [0.1.3](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.2...web-v0.1.3) (2026-12-02)


### Features

* update fly location ([c2e7465](https://github.com/Guiguerreiro39/security-path/commit/c2e74657f20f3c7f446dc690284a1e14d87d26dd))
* update fly location ([8744b5c](https://github.com/Guiguerreiro39/security-path/commit/8744b5c5f24a29ca8a0f165e81db6952ecc42a61))

## [0.1.2](https://github.com/Guiguerreiro39/security-path/compare/web-v0.1.1...web-v0.1.2) (2026-12-02)


### Features

* **api:** add a completion table, repository and GET /api/v1/progress ([33a6f8b](https://github.com/Guiguerreiro39/security-path/commit/33a6f8b84ca8760d66aa99af3fe0d1912792cfa1))
* **api:** add a completion table, repository and GET /api/v1/progress ([57a80e0](https://github.com/Guiguerreiro39/security-path/commit/57a80e0444d452fd52cfc5c36589275dd32d006f))
* **api:** derive badges from completions ([dff0cfc](https://github.com/Guiguerreiro39/security-path/commit/dff0cfc08e041c8f4ba884afed5c0d98a88e5f16))
* **api:** derive badges from completions ([0b3d501](https://github.com/Guiguerreiro39/security-path/commit/0b3d5016c119783448ecc1cf02d9d30dcc04711b)), closes [#23](https://github.com/Guiguerreiro39/security-path/issues/23)
* **api:** learner-only auth (sign-up disabled, seeded learner, guarded /api/v1) ([e574920](https://github.com/Guiguerreiro39/security-path/commit/e574920bf1f683408108473607d4bd3236600abd))
* **api:** tick and untick a step via completions ([c3a664b](https://github.com/Guiguerreiro39/security-path/commit/c3a664b652a9d9fbc18b4d685b0e4e10fe328a78))
* **api:** tick and untick a step via completions ([36cc56d](https://github.com/Guiguerreiro39/security-path/commit/36cc56d8f28f5d42e92aec912e1921af2f502e30))
* **web:** add badges page with progress rings ([6cb3c9f](https://github.com/Guiguerreiro39/security-path/commit/6cb3c9f7b6722dff9662794dc44b624bc9238fc5))
* **web:** add badges page with progress rings ([cf261f0](https://github.com/Guiguerreiro39/security-path/commit/cf261f09fa07f7b59bf1856da7a456e64f5d1ba8))
* **web:** add the app shell, login, and design tokens ([e21f978](https://github.com/Guiguerreiro39/security-path/commit/e21f978a0f76518e1b4d0db02c8531266bf04391))
* **web:** add the app shell, login, and design tokens ([971fede](https://github.com/Guiguerreiro39/security-path/commit/971fede1981484d66e5fcd07142ecc422efb20d7))
* **web:** add the roadmap page with collapsible phases ([2201245](https://github.com/Guiguerreiro39/security-path/commit/2201245a6812ab3f5da3e4386d97687af7a65785))
* **web:** add the roadmap page with collapsible phases ([22ac89a](https://github.com/Guiguerreiro39/security-path/commit/22ac89ab345f64a4eec5ae409e352850417ebb6b))
* **web:** show an inline band when a tick unlocks a badge ([5f7c304](https://github.com/Guiguerreiro39/security-path/commit/5f7c3048860bcd175e7f2a95f8154b2c07054263))
* **web:** show an inline band when a tick unlocks a badge ([c469433](https://github.com/Guiguerreiro39/security-path/commit/c469433763230ebf3014480eeb1c60157dd77bfb))
* **web:** show the current phase, next step, and load states on home ([758e891](https://github.com/Guiguerreiro39/security-path/commit/758e8919c0d2d37c85dc10c556fbb4301a989bf4))
* **web:** show the current phase, next step, and load states on home ([0adc0fa](https://github.com/Guiguerreiro39/security-path/commit/0adc0fa78c28085afe2dd69c06705ddca768362c))
* **web:** show weekly streak on home and in the hud ([139d4e8](https://github.com/Guiguerreiro39/security-path/commit/139d4e83697628b897aa0dca11a9a29130efbb8a))
* **web:** show weekly streak on home and in the hud ([75a1044](https://github.com/Guiguerreiro39/security-path/commit/75a1044f07cd7bcedb08d719d65158e7a7178b6e))
* **web:** tick and untick with optimistic update, hud undo and error recovery ([5640f36](https://github.com/Guiguerreiro39/security-path/commit/5640f360b81039acb389d0ff3bd9f0d2c43ac3c7))
* **web:** tick and untick with optimistic update, hud undo and error recovery ([efad0b1](https://github.com/Guiguerreiro39/security-path/commit/efad0b158c0932860c97fcc0513e9561751aa015))


### Bug Fixes

* **web:** ignore a second mark complete click and fold in review nits ([3aa02dd](https://github.com/Guiguerreiro39/security-path/commit/3aa02dde54f728577aafe57048f9c7f6f261db5f))
* **web:** open the unlock band only for ticks on home ([8499081](https://github.com/Guiguerreiro39/security-path/commit/84990813c19d4acf5544484d74dc9aa489fc5925))
* **web:** show the full hud line at 375 and play week-fill only on the tick ([d575f95](https://github.com/Guiguerreiro39/security-path/commit/d575f958e4e1c2fff9d3277c2b7afc78f3a8d0aa))
* **web:** singular week at 1 and drop dead biome suppression ([ddb433d](https://github.com/Guiguerreiro39/security-path/commit/ddb433d3a0b12ad14aeab5214ef8d5dadfc88088))
* **web:** skip ticked then-steps and tighten home states ([21a7210](https://github.com/Guiguerreiro39/security-path/commit/21a72107e74b43e1da558ac5074dd02e3bc9491f))


### Refactoring & Architecture

* remove dead composite adapter, rate-limit options and cursor helper ([172d7c2](https://github.com/Guiguerreiro39/security-path/commit/172d7c228a743c09c1ec5fbcc3b3d190d3ec8beb))
* **web:** drop adminClient, the role UI and authorization passthrough ([cda0b89](https://github.com/Guiguerreiro39/security-path/commit/cda0b8928d62a74041a2b1553ad4afe674cdaf06))
* **web:** drop the orphaned user menu and theme switcher ([a576687](https://github.com/Guiguerreiro39/security-path/commit/a57668744b35a85e6ea68c126b9198ce7199e65b))
* **web:** keep the xp line as one text run ([419d7f0](https://github.com/Guiguerreiro39/security-path/commit/419d7f0096598787fbd0e30f917881522d33d6fa))
* **web:** remove sentry and datadog adapters and env keys ([390008d](https://github.com/Guiguerreiro39/security-path/commit/390008d6834d1ccd410e6565e28f59a223099616))
* **web:** remove tasks, files, showcase, live query and rbac slices ([8aec808](https://github.com/Guiguerreiro39/security-path/commit/8aec808d7b1cbde4c914b5dfdff61755795eba25))
* **web:** remove unused shadcn components and dependencies ([4e03cc7](https://github.com/Guiguerreiro39/security-path/commit/4e03cc76dc8c7e0ff56c9cca494edd04ab2c9f0d))


### Documentation

* configure agent skills for the security-path tracker ([fbf22ae](https://github.com/Guiguerreiro39/security-path/commit/fbf22ae9b63798c9b5737ec6f297169c68d788cf))
* describe single-Learner auth and the LEARNER_* seed keys ([cecd72d](https://github.com/Guiguerreiro39/security-path/commit/cecd72dc2d9173012208b4f771e8116e3c9c9556))
* **web:** describe only the auth shell and drop the old verification skill ([df95964](https://github.com/Guiguerreiro39/security-path/commit/df9596472a7fd1fc15ca7202a76adc0f375a9569))


### CI/CD & Governance

* add fly deploy config and release images ([49fcd54](https://github.com/Guiguerreiro39/security-path/commit/49fcd54ad179c34f8208af509d043cbecf0e6d4c))
* add fly deploy config and release images ([e05e365](https://github.com/Guiguerreiro39/security-path/commit/e05e365ab5f5ba27575f362e3d0a8086ce4116b6))
* hoist CI, lefthook, commitlint and release-please to the repo root ([b1ee892](https://github.com/Guiguerreiro39/security-path/commit/b1ee8925cb542d0904a02d9f9186fd9d10863a6d))
