The passkey build of `@convex-dev/auth` comes from [upstream commit a42653e](https://github.com/get-convex/convex-auth/commit/a42653e7d0cd5be9ab2813c9387e0400eaea2699). Its original preview package URL returned HTTP 404 during a clean deployment. The npm release with the same version number has different contents.

The vendored archive contains the 311 files from the original pnpm cache entry. Each file was checked against its cached SHA-512 integrity value before repackaging. The lockfile records the new archive checksum. The original tarball checksum was `sha512-QN1hLpZcTFmfgac/BsBhQP2NrFvFx+wBMeMxKh70sXCxqMTXAXuUcEnCU2uaDhJ9+lSQFA01kFVYEwG9aVKyuw==`.

The package declares the Apache License 2.0. Its OAuth attribution notice is included in the archive.
