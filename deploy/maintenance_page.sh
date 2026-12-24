#!/usr/bin/env bash
# Write the page Caddy answers with while the api cannot answer (deploy/maintenance.html) with its links to IDTrack's
# documentation at the address the server's settings give (IDTRACK_WEB_DOCS_URL, SETUP.md, section 6), so that the
# page follows the documentation to a name of its own as every other page of the site does; its style, allowed by its
# hash in the Caddy files, is not touched.
#
#   deploy/maintenance_page.sh <the server's settings file> <the page to write>
#
# Run by deploy/vm/install_host.sh on the virtual machine (SETUP.md, section 10) and by hand without containers
# (section 12); run it again after IDTRACK_WEB_DOCS_URL changes. The page is written in place (a file mounted into a
# container keeps showing the file it was when the container started if it is replaced by another).
set -euo pipefail
settings="${1:?usage: maintenance_page.sh <the server settings file> <the page to write>}"
out="${2:?usage: maintenance_page.sh <the server settings file> <the page to write>}"
template="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/maintenance.html"
# The server's default (api/idtrack_web_api/config.py, DOCS_URL), which the template links to.
default="https://idtrack.readthedocs.io/en/stable/"
docs="$(sed -n 's/^IDTRACK_WEB_DOCS_URL=//p' "$settings" | tail -n 1)"
docs="${docs:-$default}"
# As the server reads the setting: an https address of the documentation's root, ending in "/"; nothing that could
# leave the attribute.
docs="${docs%/}/"
if [[ ! "$docs" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~%/-]*)?$ ]]; then
    echo "maintenance_page: IDTRACK_WEB_DOCS_URL=$docs in $settings is not the documentation's root, https://<domain>[/<path>]/" >&2
    exit 2
fi
links="$( (grep -o "href=\"$default\"" "$template" || true) | wc -l)"
if (( links == 0 )); then
    echo "maintenance_page: $template links no documentation at $default" >&2
    exit 2
fi
page="$(sed "s|href=\"$default\"|href=\"$docs\"|g" "$template")"
install -d -m 755 "$(dirname "$out")"
printf '%s\n' "$page" > "$out"
chmod 644 "$out"
echo "$out: $links links to $docs"
