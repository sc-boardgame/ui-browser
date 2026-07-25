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

{{/*
The nginx upstream, as a bare host:port. `server.upstream` is the escape hatch for anything the
host/port pair cannot express (an FQDN in another namespace, an external gateway).
*/}}
{{- define "ui-browser.serverUpstream" -}}
{{- if .Values.server.upstream -}}
{{- .Values.server.upstream -}}
{{- else -}}
{{- printf "%s:%v" (required "server.host is required (or set server.upstream)" .Values.server.host) (required "server.port is required (or set server.upstream)" .Values.server.port) -}}
{{- end -}}
{{- end }}

{{- define "ui-browser.configMapName" -}}
{{- printf "%s-nginx" (include "ui-browser.fullname" .) -}}
{{- end }}
