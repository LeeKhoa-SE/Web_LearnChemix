# Disposable restore rehearsal. No host ports or existing database connections.
$ErrorActionPreference = 'Stop'
$name = 'lc-restore-' + [guid]::NewGuid().ToString('N')
function Invoke-DrillDocker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker drill failed at $($args[0])" }
}
$root = Split-Path $PSScriptRoot
$migrations = Join-Path $root 'apps/api/src/database/prisma/migrations'
Invoke-DrillDocker run --rm -d --network none --name $name -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine
try {
    Invoke-DrillDocker cp "$PSScriptRoot/postgres/init-extensions.sql" "${name}:/tmp/init.sql"
    Invoke-DrillDocker cp $migrations "${name}:/tmp/migrations"
    $script = @'
set -eu
export PGUSER=postgres
for i in $(seq 1 60); do
  pg_isready -h 127.0.0.1 -q && break
  sleep 1
done
createdb original
createdb restored
for file in /tmp/init.sql /tmp/migrations/*/migration.sql; do
  psql -Xq -v ON_ERROR_STOP=1 original -f "$file"
done
psql -Xq -v ON_ERROR_STOP=1 original -c "INSERT INTO grades VALUES(gen_random_uuid(),'GRADE_8','Demo 8','THCS',8)"
pg_dump -Fc original -f /tmp/sample.dump
pg_restore --exit-on-error -d restored /tmp/sample.dump
for db in original restored; do
  psql -XAt -v ON_ERROR_STOP=1 "$db" -c "SELECT * FROM grades" > "/tmp/$db.rows"
  psql -XAt -v ON_ERROR_STOP=1 "$db" -c "SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public' ORDER BY 1" > "/tmp/$db.tables"
done
cmp /tmp/original.rows /tmp/restored.rows
cmp /tmp/original.tables /tmp/restored.tables
test "$(wc -l < /tmp/restored.rows)" -eq 1
test "$(grep -c '|t$' /tmp/restored.tables)" -eq 58
echo 'PASS: restored sample, table list and 58 RLS flags'
'@
    Invoke-DrillDocker exec $name sh -c ($script.Replace("`r",""))
} finally {
    Invoke-DrillDocker stop -t 2 $name
}
