// Shared by browser sync and the classic push worker. Existing settings and
// migration markers can predate both the repository and account renames.
export const DEFAULT_REPO='AbirAz204/Osh-priv';
export const LEGACY_REPO='AbirAz204/Osh-data';
export function canonicalRepo(repo){
 if(/^(amordechai-dn|AbirAz204)\/Osh(-priv)?$/i.test(repo))return DEFAULT_REPO;
 if(/^(amordechai-dn|AbirAz204)\/Osh-data$/i.test(repo))return LEGACY_REPO;
 return repo;
}
