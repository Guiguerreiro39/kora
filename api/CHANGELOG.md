# Changelog

## [1.11.0](https://github.com/Guiguerreiro39/kora/compare/api-v1.10.0...api-v1.11.0) (2026-12-24)


### Features

* **flow-studio,web:** add Kora Flow Studio and pure Step Note autosave model ([cd63ce3](https://github.com/Guiguerreiro39/kora/commit/cd63ce3b46ffb4f6228e5e391fd1c5fc10ae1cae))
* **flow-studio:** add check:models CLI, CI workflow gate, and agent docs ([#195](https://github.com/Guiguerreiro39/kora/issues/195)) ([351ccf1](https://github.com/Guiguerreiro39/kora/commit/351ccf197dc61ad30d16c70320680e21d4d778ae))


### Bug Fixes

* **api,web:** resolve concurrency, quota, SSE abort, and cache races verified by TLA-ts ([e380331](https://github.com/Guiguerreiro39/kora/commit/e3803310a6a0018a4a687026176123164f464906))
* **api,web:** resolve concurrency, quota, SSE abort, and cache races verified by TLA-ts ([944f2dd](https://github.com/Guiguerreiro39/kora/commit/944f2dd19281f044c9d738b0c6c4776d10b6efea))
* **api:** close async draft path generation concurrency races ([3f2f7f3](https://github.com/Guiguerreiro39/kora/commit/3f2f7f38888d9c5a7660490557191cee982e5526))
* **api:** close async Draft Path generation concurrency races and add formal verification skill ([04f3c05](https://github.com/Guiguerreiro39/kora/commit/04f3c05bed4bc1bbb77a15a50e9c9ef85f072909))

## [1.10.0](https://github.com/Guiguerreiro39/kora/compare/api-v1.9.0...api-v1.10.0) (2026-12-17)


### Features

* **api,web:** add Home Needs attention queue for Drafts, Quizzes, and Summaries ([e7330c9](https://github.com/Guiguerreiro39/kora/commit/e7330c91dffb9ee12ed952ae17c03d17354fa82e))
* **api,web:** add Home recent activity timeline with passed-quiz deduplication ([98cafd5](https://github.com/Guiguerreiro39/kora/commit/98cafd5b4ff03a213cad67f64185fc20cc518f69))
* **api,web:** add permanent authenticated Home foundation and navigation ([4f5a932](https://github.com/Guiguerreiro39/kora/commit/4f5a932a74facd26a0db324c2c0849407f5e6d8d))
* **api,web:** learner Home dashboard and starter topic removal ([d6484ad](https://github.com/Guiguerreiro39/kora/commit/d6484ad563fad43016ae821236a82c164ef999ee))


### Bug Fixes

* **api,web:** resolve spec [#170](https://github.com/Guiguerreiro39/kora/issues/170) interrogate audit findings ([1f77867](https://github.com/Guiguerreiro39/kora/commit/1f77867fd8e3605bff41f3a494279f07e4d5c7f8))
* **web,api:** harden retro guardrails, SSE EOF handling, and agent docs ([7a5d0f1](https://github.com/Guiguerreiro39/kora/commit/7a5d0f189605dc156a92d20dc57cddd4137920b3))
* **web,api:** harden retro guardrails, SSE EOF handling, and agent docs ([f1d68a5](https://github.com/Guiguerreiro39/kora/commit/f1d68a5adcd4e77059991550700880d7bcbd1d25))

## [1.9.0](https://github.com/Guiguerreiro39/kora/compare/api-v1.8.0...api-v1.9.0) (2026-12-15)


### Features

* complete Kora rebrand, brand kit, and public Landing page ([44f4f80](https://github.com/Guiguerreiro39/kora/commit/44f4f80ba420d0c7fb807e28259e904bb5d8d7b9))
* rebrand packages, containers, workflows, and docs to kora ([1450448](https://github.com/Guiguerreiro39/kora/commit/1450448b3e87d74b6d8ca9502c2471d0c25e5d2d))


### Bug Fixes

* **web,docs:** resolve spec [#158](https://github.com/Guiguerreiro39/kora/issues/158) interrogate findings ([5210008](https://github.com/Guiguerreiro39/kora/commit/521000803c6711e5d3c8279bc393a69dfafc839c))

## [1.8.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.7.0...api-v1.8.0) (2026-12-15)


### Features

* deep, scope-calibrated AI generations across Intake, Draft Paths, and study tools ([65d7430](https://github.com/Guiguerreiro39/security-path/commit/65d7430831d8554707a4469d92fc6a87acb12db4))
* **intakes:** add live blueprint and per-chapter generation progress ([4a31f83](https://github.com/Guiguerreiro39/security-path/commit/4a31f83408f84a8259e341e16572b97a04ffaeeb))
* **intakes:** add live draft path generation telemetry and brief recap ([9570f23](https://github.com/Guiguerreiro39/security-path/commit/9570f239d92e0c4ed7cad9961eb292414f63d3f7))
* **intakes:** add targeted Draft Path revisions, real progress UI, and depth chips ([d76aa22](https://github.com/Guiguerreiro39/security-path/commit/d76aa22cac02d501ed89d77ed81acf770bf5067f))
* **intakes:** enrich Intake Brief with horizon, depth, deep grilling, and live panel ([8b6f14f](https://github.com/Guiguerreiro39/security-path/commit/8b6f14f3e64e44d8fcd5dd6075e40b5575728fa3))
* **intakes:** implement multi-pass Draft Path pipeline and progress API ([3201541](https://github.com/Guiguerreiro39/security-path/commit/3201541c88a5587c80c1b1ebfe56ae05b5a2c81b))
* polish workspace layouts, reading modals, and live draft path progress ([8abef9c](https://github.com/Guiguerreiro39/security-path/commit/8abef9c7c337cb7163004e386546ea8c19c37590))
* **quizzes:** upgrade Quizzes to 6-8 scenario questions calibrated to Intake Brief ([42fff60](https://github.com/Guiguerreiro39/security-path/commit/42fff60a09d5b8a3570f6edd779fc852f0a5b0e6))
* **step-learning:** deepen Study Guides and upgrade Step Tutor to strong model ([6c6c4cd](https://github.com/Guiguerreiro39/security-path/commit/6c6c4cd4ba01ac7007f0ba5a5bc75643864917c8))
* **summaries:** ground Chapter Summaries in Study Guides on strong model ([20e5bb4](https://github.com/Guiguerreiro39/security-path/commit/20e5bb45382ccbe227730e0986e40f9a243d9b42))


### Bug Fixes

* **ai:** refine Intake, Study Guide, Quiz prompts and eval grader ([037e3b5](https://github.com/Guiguerreiro39/security-path/commit/037e3b5692ac337413689862d061e41a35bd4329))
* **intakes,progress:** resolve spec [#147](https://github.com/Guiguerreiro39/security-path/issues/147) interrogate findings ([47ecf1c](https://github.com/Guiguerreiro39/security-path/commit/47ecf1c2ffcd30c69aee1e36d8e6d0867d5e8ee1))
* resolve interrogate findings for legacy quizzes, worker abort, and quota leak ([ecba5f0](https://github.com/Guiguerreiro39/security-path/commit/ecba5f09a513909242ad343c7e40969becda71d1))

## [1.7.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.6.0...api-v1.7.0) (2026-12-09)


### Features

* add branching paths DAG, skill-tree view, and Stage 3 preview ([4ada8ba](https://github.com/Guiguerreiro39/security-path/commit/4ada8ba6e7d1b108ed316ffaad0dd4e40f423210))
* **ai:** cut over to ai sdk v7, semantic model tiers, typed prompts, and intake_chat quota 60 ([723202a](https://github.com/Guiguerreiro39/security-path/commit/723202a2e4e3f632e5ece6f810b602ae3eef8bbb))
* **ai:** implement two-step retrieve-then-structure generateDraftPath pipeline with split retry ([0c767b0](https://github.com/Guiguerreiro39/security-path/commit/0c767b0eb76f486555a9978144f7908ab3c7fb9a))
* **api:** implement on-demand study guide, step tutor, quiz grounding, and eval gates ([da74854](https://github.com/Guiguerreiro39/security-path/commit/da74854bfdbfb463ec5fa04eb831c91244748105))
* branching paths with chapter prerequisite DAG, skill-tree view, and Stage 3 preview ([2eaa625](https://github.com/Guiguerreiro39/security-path/commit/2eaa6252668905637f29f130ebd4674c00885fe5))
* **db:** add step study guide schema, tutor messages, quotas, and intake gating ([6ea4de0](https://github.com/Guiguerreiro39/security-path/commit/6ea4de0aa2b0393493c3c4458817c01f8e615455))
* **eval:** add live-Gemini Vitest eval harness and 6 intake scenarios ([3086735](https://github.com/Guiguerreiro39/security-path/commit/3086735042fa7d6429e548dd215d8b31568a3e68))
* **intakes:** add conversational Intake Brief, explicit convergence, and two-step Draft Path synthesis ([a6bfe0b](https://github.com/Guiguerreiro39/security-path/commit/a6bfe0b47e7bb72283904b2b216e53e5feaa77de))
* **intakes:** add stage 2 adaptive scoping and chat-triggered generation ([0d6df40](https://github.com/Guiguerreiro39/security-path/commit/0d6df40eb253a82e59d2f374472e21438dbab413))
* **intakes:** persist intake brief, live right rail, and idempotent turn 1 opener ([d5b3304](https://github.com/Guiguerreiro39/security-path/commit/d5b33042baafbbf98a9491a64d03447cceb81fa5))
* **intakes:** support stage 3 Q&A, tool-triggered revisions, and direct quick chips ([2cdb1b4](https://github.com/Guiguerreiro39/security-path/commit/2cdb1b454564748af9888093e59ebd3187f155a8))
* **step-learning:** add on-demand Study Guides, Step Tutor, and Companion Rail ([b5462d4](https://github.com/Guiguerreiro39/security-path/commit/b5462d46aa20a6fdab71987c6bb7fc4305fffcad))


### Bug Fixes

* **ai:** describe IntakeBrief patch fields and allow SDK tool-input self-correction ([631b300](https://github.com/Guiguerreiro39/security-path/commit/631b3007a2404980deb266c8dc43fbe80e44b3aa))
* **ai:** simplify Gemini Draft Path structured output schema for FSM limits ([9719b02](https://github.com/Guiguerreiro39/security-path/commit/9719b027e8be3e06f134326b484d33fd1d2b302f))
* **intakes:** resolve interrogate audit findings for streaming, brief atomicity, and SSE recovery ([5f1e910](https://github.com/Guiguerreiro39/security-path/commit/5f1e910bd44c07b9d7bc842754895364d3cb61e7))

## [1.6.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.5.0...api-v1.6.0) (2026-12-05)


### Features

* migrate Kora from Fly.io and Turso to Coolify and PostgreSQL 17 ([89966d4](https://github.com/Guiguerreiro39/security-path/commit/89966d44e7926134a7963661c549b521b12cdc93))

## [1.5.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.4.1...api-v1.5.0) (2026-12-05)


### Features

* async Draft Path generation, interactive Resources, and two-column Intake layouts ([14b6241](https://github.com/Guiguerreiro39/security-path/commit/14b62419062a1ee2c7101f5cb8da7e58bb2038f7))
* **intakes:** enforce deep-linked Resources, actionable Study Briefs, and quality retries ([c840083](https://github.com/Guiguerreiro39/security-path/commit/c840083caf787fda41c3568714b445825c572247))
* **intakes:** enqueue async Draft Path generation from chat and preserve Stage 3 draft ([9100686](https://github.com/Guiguerreiro39/security-path/commit/9100686e7a5aa18790396234c09d1f661ceaf598))
* merge ticket [#73](https://github.com/Guiguerreiro39/security-path/issues/73) (async Draft Path generation and polling UX) ([7f953f9](https://github.com/Guiguerreiro39/security-path/commit/7f953f9a0359b7eb57c2a6484c58fb36f9d555aa))
* merge ticket [#75](https://github.com/Guiguerreiro39/security-path/issues/75) (async chat auto-generation and Stage 3 draft preservation) ([cc25a77](https://github.com/Guiguerreiro39/security-path/commit/cc25a77decae9867e70a2e358249c5bac1658b8e))
* merge ticket [#77](https://github.com/Guiguerreiro39/security-path/issues/77) (specific Steps, actionable Study Briefs, and quality retries) ([9e57e81](https://github.com/Guiguerreiro39/security-path/commit/9e57e81fd6efa5c55df0a353728ce733ebf710af))


### Bug Fixes

* **intakes,paths:** resolve interrogate race, recovery, and URL findings ([62a0af9](https://github.com/Guiguerreiro39/security-path/commit/62a0af9dc252ee2a05b843af65685a2e3c333864))
* merge /interrogate audit fixes for spec [#72](https://github.com/Guiguerreiro39/security-path/issues/72) ([5dbc88d](https://github.com/Guiguerreiro39/security-path/commit/5dbc88d71ca62db0e5c2b9cfd3ecd0cd0ed31b73))

## [1.4.1](https://github.com/Guiguerreiro39/security-path/compare/api-v1.4.0...api-v1.4.1) (2026-12-05)


### Documentation

* **adr:** specify coolify docker compose and postgresql 17 migration ([3c91da0](https://github.com/Guiguerreiro39/security-path/commit/3c91da00c719d35bfc6a1a54719c25d785315f78))
* **adr:** specify coolify docker compose and postgresql 17 migration ([f9dc85e](https://github.com/Guiguerreiro39/security-path/commit/f9dc85eddf7c511f8a0dff7e4f668b7a2cc4b2c4))

## [1.4.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.3.0...api-v1.4.0) (2026-12-05)


### Features

* add db-backed multi-path foundation, rebuilt appsec seed, and path switcher ui ([0ba85c6](https://github.com/Guiguerreiro39/security-path/commit/0ba85c64aa2f7b8db121de675d3ae044c504ea16))
* add dedicated step workspace, sequential locking, skip override, and custom resources ([980b736](https://github.com/Guiguerreiro39/security-path/commit/980b736dc67a67b37d2a1562f046b08219eebd83))
* add intake chat, search-grounded draft path generation, start path, and ai quotas ([b6cc706](https://github.com/Guiguerreiro39/security-path/commit/b6cc7069f11aa0eb7e78d9d87705f3ba42388134))
* add lazy step quizzes with server grading and pass-to-unlock ([3a650e1](https://github.com/Guiguerreiro39/security-path/commit/3a650e16b425e5211ebb7bfd85e67b0134c191d3))
* add learner-isolated path archive, unarchive, and delete endpoints ([d905096](https://github.com/Guiguerreiro39/security-path/commit/d905096a5222d22ab6fea56c2081a7c15f274cbc))
* add multi-user sign-up, invite-code gate, timezone settings, and Kora rebrand ([0f7b54a](https://github.com/Guiguerreiro39/security-path/commit/0f7b54a85abf08f871516a35bb5959c3bc080bcf))
* add on-demand streaming chapter summaries grounded in steps and notes ([9e72aee](https://github.com/Guiguerreiro39/security-path/commit/9e72aee6adcb7dc415fff95ed393976ab10e6791))
* add per-step markdown notes with auto-save and path notes roll-up ([b90f418](https://github.com/Guiguerreiro39/security-path/commit/b90f41887d194ba124e54ef6801dd696b60c0e29))
* add resumable intakes, discard draft, and draft path refinement ([1b029c4](https://github.com/Guiguerreiro39/security-path/commit/1b029c4a381cd25f8f4b3c649926b4b81c8e677e))
* kora multi-user learning path platform ([8b9bc1d](https://github.com/Guiguerreiro39/security-path/commit/8b9bc1d39ec9b4092e4dfce62c65622faed35b9f))
* revamp intake clarify chat, draft path progression, and original intake ([4fdd11c](https://github.com/Guiguerreiro39/security-path/commit/4fdd11cb8f42dd6eaaa276740ed3b9a0cad4b22c))
* revamp today left column, preserve plan scroll, gate chapter summaries, add loaders ([b6f63f1](https://github.com/Guiguerreiro39/security-path/commit/b6f63f13595e3c076003e7ffc1d5e467d1880f0e))
* **web:** kora UX and interaction craft (spec [#61](https://github.com/Guiguerreiro39/security-path/issues/61)) ([9ffb272](https://github.com/Guiguerreiro39/security-path/commit/9ffb27271ab303a9bc6be2abc9e751b2b51cc8de))


### Bug Fixes

* **api:** harden url reachability, intake concurrency, json parsing, and ai quotas ([ce15cef](https://github.com/Guiguerreiro39/security-path/commit/ce15cefa41d487e84cd95373f8bf9e38fb5957cd))

## [1.3.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.2.0...api-v1.3.0) (2026-12-02)


### Features

* update fly location ([c2e7465](https://github.com/Guiguerreiro39/security-path/commit/c2e74657f20f3c7f446dc690284a1e14d87d26dd))
* update fly location ([8744b5c](https://github.com/Guiguerreiro39/security-path/commit/8744b5c5f24a29ca8a0f165e81db6952ecc42a61))

## [1.2.0](https://github.com/Guiguerreiro39/security-path/compare/api-v1.1.0...api-v1.2.0) (2026-12-02)


### Features

* **api:** add a completion table, repository and GET /api/v1/progress ([33a6f8b](https://github.com/Guiguerreiro39/security-path/commit/33a6f8b84ca8760d66aa99af3fe0d1912792cfa1))
* **api:** add a completion table, repository and GET /api/v1/progress ([57a80e0](https://github.com/Guiguerreiro39/security-path/commit/57a80e0444d452fd52cfc5c36589275dd32d006f))
* **api:** add a pure deriveProgress for XP, Phase and overall progress, and the current Step ([e70c98a](https://github.com/Guiguerreiro39/security-path/commit/e70c98a2ed3fdafa3a1b085709f7a9be9e2f25e0))
* **api:** add a pure deriveProgress for XP, Phase and overall progress, and the current Step ([67131ae](https://github.com/Guiguerreiro39/security-path/commit/67131aec80f8f95fdea8f1ae74ca68e7aba8ffa0))
* **api:** add roadmap.json seed, lock file and parseRoadmap validation ([28ea257](https://github.com/Guiguerreiro39/security-path/commit/28ea2571a55d88a0c92971f2ce8088bcd113ebe0))
* **api:** derive badges from completions ([dff0cfc](https://github.com/Guiguerreiro39/security-path/commit/dff0cfc08e041c8f4ba884afed5c0d98a88e5f16))
* **api:** derive badges from completions ([0b3d501](https://github.com/Guiguerreiro39/security-path/commit/0b3d5016c119783448ecc1cf02d9d30dcc04711b)), closes [#23](https://github.com/Guiguerreiro39/security-path/issues/23)
* **api:** derive weekly streaks in lisbon time ([d288905](https://github.com/Guiguerreiro39/security-path/commit/d288905e66a9ce5a4c015b382f88b690e7ec4ff3))
* **api:** derive weekly streaks in lisbon time ([24ee09e](https://github.com/Guiguerreiro39/security-path/commit/24ee09e161e3c5345e95eb1cc3855e4ffaec9ac4))
* **api:** disable sign-up, guard /api/v1/* and use 90-day sessions ([34792b0](https://github.com/Guiguerreiro39/security-path/commit/34792b07a15ba2642f51679a2f13e66a9fa3e8dc))
* **api:** learner-only auth (sign-up disabled, seeded learner, guarded /api/v1) ([e574920](https://github.com/Guiguerreiro39/security-path/commit/e574920bf1f683408108473607d4bd3236600abd))
* **api:** load the roadmap at boot via ROADMAP_PATH and fail fast on an invalid file ([07b5706](https://github.com/Guiguerreiro39/security-path/commit/07b5706ce74bf8a44aa5be5bb3808a2bf4bf30c4))
* **api:** lock roadmap step ids so edits keep completions ([25f5937](https://github.com/Guiguerreiro39/security-path/commit/25f59372eb20a9dd50bfced6f1d0b4e96f3a86b3))
* **api:** lock roadmap step ids so edits keep completions ([4196c40](https://github.com/Guiguerreiro39/security-path/commit/4196c40d94eb24a0595b7ead1cd92ca9deb0bff8))
* **api:** roadmap.json schema, loader and seeded plan ([5807fb7](https://github.com/Guiguerreiro39/security-path/commit/5807fb7537965247ffdd3e8fa0c871651f3c6b80))
* **api:** seed the single Learner from LEARNER_EMAIL and LEARNER_PASSWORD ([a155ac3](https://github.com/Guiguerreiro39/security-path/commit/a155ac35430456a8a1b628c9b77f60d4117108b8))
* **api:** tick and untick a step via completions ([c3a664b](https://github.com/Guiguerreiro39/security-path/commit/c3a664b652a9d9fbc18b4d685b0e4e10fe328a78))
* **api:** tick and untick a step via completions ([36cc56d](https://github.com/Guiguerreiro39/security-path/commit/36cc56d8f28f5d42e92aec912e1921af2f502e30))
* **web:** add the app shell, login, and design tokens ([e21f978](https://github.com/Guiguerreiro39/security-path/commit/e21f978a0f76518e1b4d0db02c8531266bf04391))
* **web:** add the app shell, login, and design tokens ([971fede](https://github.com/Guiguerreiro39/security-path/commit/971fede1981484d66e5fcd07142ecc422efb20d7))


### Bug Fixes

* **api:** refuse a second learner and close unused auth paths ([dba016b](https://github.com/Guiguerreiro39/security-path/commit/dba016bb51c51f3cf052dd5a7ff6fc382a5dc454))


### Refactoring & Architecture

* **api:** drop redis, storage, worker and metrics env keys and compose services ([e65503d](https://github.com/Guiguerreiro39/security-path/commit/e65503dd1b78c689bd473c39967e4746ff642d9e))
* **api:** drop sse-only shutdown signal and idle sweep from container and runtime ([fa03c1a](https://github.com/Guiguerreiro39/security-path/commit/fa03c1aeee761944ac3c36f02d314914e4d57577))
* **api:** drop the admin plugin, RBAC and bearer auth ([930a33f](https://github.com/Guiguerreiro39/security-path/commit/930a33f64b01a606c66eabcd9b7f9e4dc699a700))
* **api:** regenerate a fresh auth-only initial migration ([a652209](https://github.com/Guiguerreiro39/security-path/commit/a65220902555b4c82488a5607107ddf847e4fcc3))
* **api:** remove redis, cache and prometheus metrics ([ee45a16](https://github.com/Guiguerreiro39/security-path/commit/ee45a16f7ba192d9b88d7fa6a58cd0480a00e4ea))
* **api:** remove tasks, files, storage and realtime slices ([c25176e](https://github.com/Guiguerreiro39/security-path/commit/c25176ee6b4f27dc0aa77566d486d933c4a8f68f))
* **api:** remove the queue, worker and auth prune job ([964d091](https://github.com/Guiguerreiro39/security-path/commit/964d091330cf6f51b5331f7abc1e21cfd5b0c4ac))
* **api:** warn when boot cannot list completions and drop the legacy lock parser ([2327694](https://github.com/Guiguerreiro39/security-path/commit/2327694dac759c715e036c87a4f7aea35f4c8de8))
* remove dead composite adapter, rate-limit options and cursor helper ([172d7c2](https://github.com/Guiguerreiro39/security-path/commit/172d7c228a743c09c1ec5fbcc3b3d190d3ec8beb))


### Documentation

* **api:** describe only the db, auth and logger template ([e6c1daf](https://github.com/Guiguerreiro39/security-path/commit/e6c1daf4e1a1af1c5bf789d9b03c2e915bb5c20e))
* configure agent skills for the security-path tracker ([fbf22ae](https://github.com/Guiguerreiro39/security-path/commit/fbf22ae9b63798c9b5737ec6f297169c68d788cf))
* describe single-Learner auth and the LEARNER_* seed keys ([cecd72d](https://github.com/Guiguerreiro39/security-path/commit/cecd72dc2d9173012208b4f771e8116e3c9c9556))


### CI/CD & Governance

* add fly deploy config and release images ([49fcd54](https://github.com/Guiguerreiro39/security-path/commit/49fcd54ad179c34f8208af509d043cbecf0e6d4c))
* add fly deploy config and release images ([e05e365](https://github.com/Guiguerreiro39/security-path/commit/e05e365ab5f5ba27575f362e3d0a8086ce4116b6))
* hoist CI, lefthook, commitlint and release-please to the repo root ([b1ee892](https://github.com/Guiguerreiro39/security-path/commit/b1ee8925cb542d0904a02d9f9186fd9d10863a6d))
