# Changelog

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
