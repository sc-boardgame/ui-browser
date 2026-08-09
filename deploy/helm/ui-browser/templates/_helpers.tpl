{{/*
Name helpers — the standard Helm shapes, kept verbatim so anyone who has read another chart
already knows what they do.
*/}}
{{- define "ui-browser.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "ui-browser.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{- define "ui-browser.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "ui-browser.labels" -}}
helm.sh/chart: {{ include "ui-browser.chart" . }}
{{ include "ui-browser.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: sc-boardgame
{{- with .Values.commonLabels }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{- define "ui-browser.selectorLabels" -}}
app.kubernetes.io/name: {{ include "ui-browser.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "ui-browser.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "ui-browser.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Fully-qualified image reference. A digest pins the exact bytes and wins over a tag; a tag falls
back to the chart's appVersion so a values file that forgets to set one still renders something
traceable instead of `:latest`.
*/}}
{{- define "ui-browser.image" -}}
{{- $registry := .Values.image.registry | trimSuffix "/" -}}
{{- $repo := .Values.image.repository | trimPrefix "/" -}}
{{- $base := ternary $repo (printf "%s/%s" $registry $repo) (empty $registry) -}}
{{- if .Values.image.digest -}}
{{- printf "%s@%s" $base .Values.image.digest -}}
{{- else -}}
{{- printf "%s:%s" $base (default .Chart.AppVersion .Values.image.tag) -}}
{{- end -}}
{{- end }}

{{- define "ui-browser.configMapName" -}}
{{- printf "%s-nginx" (include "ui-browser.fullname" .) -}}
{{- end }}

{{/*
The RUNTIME-config ConfigMap — the SPA's own `/config.js`, not nginx's conf. A separate object
from `configMapName` above on purpose: the two have different lifecycles (this one is always
rendered; the nginx one only when an operator replaces the whole conf) and different mount points
(one file into the html root vs. the whole conf.d directory), so sharing one ConfigMap would make
the nginx mount clobber the app's file or vice versa.
*/}}
{{- define "ui-browser.runtimeConfigMapName" -}}
{{- printf "%s-runtime-config" (include "ui-browser.fullname" .) -}}
{{- end }}

{{/*
The body of `/config.js`, rendered from values. Kept in a helper so the ConfigMap and the
deployment's checksum annotation are computed from ONE expression — a checksum over a
separately-written copy would drift and stop rolling the pods.

`toJson` on the whole object rather than hand-written quotes: it escapes the value correctly for
JavaScript (JSON is a subset), so a URL containing a quote or a backslash cannot break out of the
literal and become code. The app validates the value regardless (src/platform/runtimeConfig.ts —
anything that is not an absolute http(s) URL is discarded), so a typo degrades to the built-in
default rather than reaching `window.open`.
*/}}
{{- define "ui-browser.runtimeConfigJs" -}}
{{- $config := dict "managerUrl" .Values.manager.url -}}
// Rendered by the ui-browser Helm chart from `manager.url` in values.yaml — do not edit in place;
// edit the value and re-sync. Mounted over the image's own default copy of this file.
window.__SC_UI_CONFIG__ = {{ toJson $config }};
{{- end }}

{{/*
The manager's scope-extension confirmation — `/.well-known/web-app-origin-association`.

The manager's manifest declares THIS origin in `scope_extensions`; this file is how this origin
confirms it, so that a manager installed to a home screen treats a game opened here as part of
itself rather than as leaving the app. The handshake is two-sided by design — otherwise any site
could claim any other — which is why this cannot live on the manager's side alone.

Derived from the SAME `manager.url` value as `/config.js`, so the origin this confirms and the
manager the menu links to can never drift apart.

`web_app_identity` is the app's manifest `id` RESOLVED — the manager's manifest sets `id: "/"`,
which resolves against its own origin to `<origin>/`. Hence the `trimSuffix`/append: the value may
be written with or without a trailing slash in values.yaml, and both must produce exactly one.

⚠️ As of Chromium 138 `scope_extensions` is DESKTOP-ONLY and WebKit has given no signal, so this
does nothing on a phone today. It is rendered anyway because it is the correct forward-looking way
to state the relationship and it costs one small file.
*/}}
{{- define "ui-browser.webAppOriginAssociation" -}}
{{- $identity := printf "%s/" (trimSuffix "/" .Values.manager.url) -}}
{{- dict "web_apps" (list (dict "web_app_identity" $identity)) | toPrettyJson -}}
{{- end }}
