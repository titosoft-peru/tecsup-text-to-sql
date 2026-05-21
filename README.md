# Arquitectura de Software — Text-to-SQL
**Versión:** 1.2  
**Fecha:** Mayo 2026  
**Proyecto:** `text-to-sql` — Sistema de Consultas en Lenguaje Natural con Caché Semántico

---

## 1. Introducción General

### 1.1 Propósito del documento

Este documento describe la arquitectura de software del sistema **Text-to-SQL con Caché Semántico**, una plataforma que permite a usuarios de una aplicación móvil Flutter realizar consultas a una base de datos relacional PostgreSQL usando lenguaje natural. El sistema traduce automáticamente las preguntas a consultas SQL mediante un modelo de lenguaje (LLM), optimizando el rendimiento a través de un caché semántico vectorial que evita regenerar SQL para preguntas similares ya procesadas.

El propósito es servir como referencia técnica para el equipo de desarrollo, facilitar el onboarding de nuevos integrantes y documentar las decisiones de diseño tomadas durante la construcción del sistema.

### 1.2 Alcance del sistema

El sistema cubre:

- **Autenticación de usuarios:** registro, login, refresh y logout con JWT y tokens de refresco.
- **Control de acceso basado en roles (RBAC):** tres roles — `admin`, `gerente` y `vendedor` — con permisos diferenciados por endpoint y visibilidad de datos.
- **Procesamiento asíncrono de preguntas:** recepción inmediata con patrón POST → polling GET.
- **Pipeline de procesamiento:** cálculo de embeddings → búsqueda en caché semántico → decisión de ruta → generación o modificación de SQL → ejecución → **humanización de la respuesta** → almacenamiento en caché.
- **Filtrado de datos por rol:** los vendedores solo acceden a sus propias órdenes (`vendedor_id`); los gerentes ven todos los datos.
- **Caché semántico vectorial:** búsqueda por similitud coseno en Qdrant para reutilizar SQL de preguntas anteriores similares (desactivado para vendedores para evitar contaminación entre roles).
- **Generación y modificación de SQL:** mediante Groq API (modelo Llama 4 Scout).
- **Ejecución segura de SQL:** sobre base de datos PostgreSQL de negocio. Solo se permiten sentencias `SELECT`.

Queda fuera del alcance: interfaces de administración web, gestión de esquemas de base de datos en caliente, facturación y multitenancy.

### 1.3 Audiencia y nivel técnico esperado

| Audiencia | Nivel esperado |
|---|---|
| Desarrolladores backend (NestJS / TypeScript) | Avanzado |
| Desarrolladores móviles (Flutter) | Intermedio — consumo de API REST |
| Arquitectos de software | Avanzado |
| Operaciones / DevOps | Intermedio — Docker, Kafka, Redis |

---

## 2. Visión Arquitectónica General

### 2.1 Estilo arquitectónico utilizado

El sistema combina tres estilos arquitectónicos complementarios:

1. **Microservicios:** cada capacidad del sistema (autenticación, embeddings, caché, validación, generación SQL, ejecución) es un servicio independiente con su propio proceso y despliegue.
2. **Arquitectura orientada a eventos (EDA):** los servicios se comunican exclusivamente a través de Apache Kafka. No existe comunicación HTTP síncrona entre microservicios (excepto el proxy de autenticación en el gateway).
3. **Patrón Saga con Orquestación:** el flujo de procesamiento de una pregunta es una saga gestionada por el `saga-orchestrator`, que coordina la secuencia de pasos y mantiene el estado en Redis.

### 2.2 Decisiones arquitectónicas clave

| Decisión | Alternativa descartada | Razón |
|---|---|---|
| Saga con **orquestación** (no coreografía) | Coreografía pura entre servicios | Cada paso depende causalmente del anterior; la orquestación centraliza el estado y simplifica la depuración |
| Patrón **POST async + GET polling** | Long-polling / WebSocket | Las redes móviles interrumpen conexiones largas; Flutter necesita el `request_id` para sobrevivir cambios de red |
| **Kafka KRaft** (sin Zookeeper) | Kafka con Zookeeper | Reduce la complejidad operacional eliminando un componente adicional |
| **bcryptjs** (puro JS) | bcrypt (binario nativo) | Los binarios nativos compilados en Windows no ejecutan en contenedores Linux/Alpine |
| **webpack: true** en NestJS monorepo | webpack: false | Sin webpack, TypeScript genera rutas anidadas incorrectas en Docker (`dist/apps/X/apps/X/src/main`) |
| **Python** para el servicio de embeddings | JavaScript | `sentence-transformers` + PyTorch no tiene equivalente de calidad en el ecosistema JS |
| **Qdrant** para caché semántico | pgvector / Pinecone | Ya existía en el proyecto original; soporta búsqueda coseno nativa y API REST/gRPC |
| **Redis** para estado de sagas y blacklist JWT | Base de datos relacional | TTL nativo, latencia sub-milisegundo, ideal para estado efímero |
| **Clean Architecture** solo en Auth y Saga | En todos los servicios | Los demás servicios son adaptadores delgados sin lógica de dominio compleja |
| **RBAC con 3 roles** (admin / gerente / vendedor) | Un único rol de usuario | El dominio requiere aislar la visibilidad de datos por vendedor y delegar la creación de usuarios al admin |
| **Cache bypass para vendedor** | Reutilizar caché para todos los roles | Un SQL cacheado de un gerente ("todas las órdenes") devuelto a un vendedor viola el aislamiento de datos |
| **`user_role` propagado en todos los DTOs** | Consultar el perfil en cada servicio | Pasar el rol en el mensaje evita llamadas adicionales a BD; cada servicio puede aplicar su propia lógica RBAC sin acoplarse al auth-service |
| **UUIDs fijos en datos semilla** | IDs auto-generados | `01_business.sql` se ejecuta antes que `02_auth.sql`; los UUIDs fijos permiten referenciar usuarios que aún no han sido insertados |
| **Bootstrap admin automático** | Crear admin manualmente en BD | Si no existe ningún usuario, el primer registro auto-asigna rol `admin`; evita el problema del huevo y la gallina para entornos nuevos |

### 2.3 Diagramas de alto nivel

#### Flujo de una solicitud

```
Flutter App
    │
    │  POST /api/v1/process  {"question": "..."}
    ▼
┌─────────────────────────────────────────────────────────────────┐
│                        API GATEWAY :8000                        │
│  • Valida JWT (blacklist en Redis)                              │
│  • Emite cmd.question.received a Kafka                          │
│  • Retorna { request_id, status: "processing" }                 │
└──────────────────────────┬──────────────────────────────────────┘
                           │ Kafka
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│                    SAGA ORCHESTRATOR                            │
│  • Mantiene estado de la saga en Redis                          │
│  • Decide la ruta: caché hit → validar / miss → generar         │
└──┬──────────┬──────────┬──────────┬──────────┬─────────────────┘
   │          │          │          │          │
   ▼          ▼          ▼          ▼          ▼
Embedding  Cache     Semantic    SQL Mod   Text-to-SQL
Service   Service   Validation  Service    Service
(Python)  (Qdrant)  (Groq LLM) (Groq LLM) (Groq LLM)
   │          │          │          │          │
   └──────────┴──────────┴──────────┴──────────┘
                           │ Kafka (evt.sql.ready)
                           ▼
              ┌────────────────────────┐
              │   SQL EXECUTOR SERVICE │
              │   • Ejecuta en PostgreSQL│
              └────────────────────────┘
                           │ evt.sql.executed
                           ▼
              ┌────────────────────────┐
              │   TEXT-TO-SQL SERVICE  │
              │   • Humaniza resultado │
              │     con Groq LLM       │
              └────────────────────────┘
                           │ evt.response.humanized
                           ▼
              ┌────────────────────────┐
              │   SAGA ORCHESTRATOR   │
              │   • Guarda en Redis   │
              │     (+ respuesta NL)  │
              └────────────────────────┘
                           │
    Flutter App ◄──── GET /api/v1/result/:id  (polling)
```

#### Tópicos Kafka

```
Comandos (orquestador → servicios):
  cmd.question.received  →  Saga Orchestrator
  cmd.embedding.compute  →  Embedding Service
  cmd.cache.search       →  Cache Service
  cmd.semantic.validate  →  Semantic Validation Service
  cmd.sql.modify         →  SQL Mod Service
  cmd.sql.generate       →  Text-to-SQL Service
  cmd.sql.execute        →  SQL Executor Service
  cmd.cache.store        →  Cache Service
  cmd.response.humanize  →  Text-to-SQL Service

Eventos (servicios → orquestador):
  evt.embedding.computed
  evt.cache.searched
  evt.semantic.validated
  evt.sql.modified
  evt.sql.generated
  evt.sql.executed
  evt.sql.execute.failed   ← fallo inmediato del executor (SQL prohibido / violación RBAC)
  evt.response.humanized

Colas de mensajes fallidos:
  dlq.embedding / dlq.cache / dlq.semantic / dlq.sql
```

---

## 3. Componentes del Sistema

### 3.1 Módulos principales y responsabilidades

| Servicio | Tecnología | Puerto | Responsabilidad |
|---|---|---|---|
| `api-gateway` | NestJS + Fastify | 8000 | Punto de entrada único. Valida JWT, emite comandos a Kafka, sirve resultados desde Redis |
| `auth-service` | NestJS + Fastify | 8010 (interno) | Registro, login, refresh, logout. Gestión de tokens JWT y refresh tokens en PostgreSQL |
| `saga-orchestrator` | NestJS + Kafka | — | Orquesta el pipeline completo. Mantiene el estado de cada saga en Redis. Implementa la máquina de estados |
| `embedding-service` | Python 3.11 | — | Calcula embeddings vectoriales (768 dimensiones) con `all-mpnet-base-v2` via `sentence-transformers` |
| `cache-service` | NestJS + Kafka | — | Busca preguntas similares en Qdrant (búsqueda coseno). Almacena nuevos embeddings tras ejecución exitosa |
| `semantic-validation-service` | NestJS + Kafka | — | Valida con Groq/Llama si dos preguntas semánticamente similares piden los mismos datos |
| `sql-mod-service` | NestJS + Kafka | — | Modifica el SQL cacheado para adaptarlo a la nueva pregunta (vía Groq/Llama) |
| `text-to-sql-service` | NestJS + Kafka | — | Genera SQL desde cero para preguntas sin caché (vía Groq/Llama). También humaniza los resultados de la ejecución SQL a lenguaje natural |
| `sql-executor-service` | NestJS + Kafka + pg | — | Ejecuta la consulta SQL en PostgreSQL con pool de conexiones (máx. 10). Mide tiempo de ejecución |

#### Librerías compartidas (libs/)

| Librería | Contenido |
|---|---|
| `@app/common` | Constantes de tópicos Kafka (`KAFKA_TOPICS`), enum `SagaState`, enum `Role` (admin / gerente / vendedor) |
| `@app/kafka-events` | DTOs tipados para todos los comandos y eventos del pipeline. Todos los DTOs incluyen el campo `user_role: string` para propagar el rol a lo largo de la saga |

#### Archivos de autorización en api-gateway

| Archivo | Descripción |
|---|---|
| `src/auth/roles.enum.ts` | Re-exportado desde `@app/common`. Define `Role.ADMIN`, `Role.GERENTE`, `Role.VENDEDOR` |
| `src/auth/roles.decorator.ts` | Decorador `@Roles(...roles)` que marca qué roles pueden acceder a cada endpoint |
| `src/auth/roles.guard.ts` | `RolesGuard` — verifica que `req.user.roles` contenga al menos uno de los roles requeridos |

### 3.2 Interfaces y APIs expuestas

#### API Gateway — REST (puerto 8000)

| Método | Ruta | Auth requerida | Descripción |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | JWT + rol `admin` | Crea un nuevo usuario. Solo el administrador puede registrar nuevos usuarios. **Excepción:** si no existe ningún usuario en el sistema, el primer registro se acepta sin JWT y auto-asigna rol `admin` (bootstrap) |
| `POST` | `/api/v1/auth/login` | No | Login, retorna JWT + refresh token + roles |
| `POST` | `/api/v1/auth/refresh` | No | Renueva el access token |
| `POST` | `/api/v1/auth/logout` | JWT | Revoca el token actual |
| `POST` | `/api/v1/process` | JWT + rol `gerente` o `vendedor` | Envía una pregunta al pipeline. Retorna `{ request_id, status: "processing" }` |
| `GET` | `/api/v1/result/:requestId` | JWT + rol `gerente` o `vendedor` | Polling del resultado. Retorna `{ request_id, status, data }` o `{ request_id, status: "failed", message }` |
| `GET` | `/api/v1/health` | No | Health check del gateway |

#### Matriz de permisos por rol

| Operación | admin | gerente | vendedor |
|---|:---:|:---:|:---:|
| Crear usuarios | ✅ | ❌ | ❌ |
| Consultar todas las órdenes | ❌ | ✅ | ❌ |
| Consultar propias órdenes | ❌ | ✅ | ✅ |
| Acceder al pipeline Text-to-SQL | ❌ | ✅ | ✅ |

> **Nota:** el rol `admin` está diseñado exclusivamente para la gestión de usuarios. No tiene acceso al pipeline de consultas.

#### Auth Service — REST (puerto 8010, solo red interna Docker)

Mismo contrato que las rutas `/auth/*` del gateway (el gateway actúa como proxy).

### 3.3 Comunicación entre componentes

- **Flutter → API Gateway:** HTTP/REST sobre TLS (en producción).
- **API Gateway → Auth Service:** HTTP interno (`http://auth-service:8010`) via proxy en `AuthProxyController`.
- **API Gateway ↔ Kafka:** produce `cmd.question.received`, consume respuestas async via Redis.
- **Saga Orchestrator ↔ todos los servicios:** 100% a través de Kafka. El orquestador produce comandos y consume eventos.
- **Servicios → Redis:** estado de sagas (`saga:{correlationId}`), resultados (`result:{requestId}`), blacklist JWT (`blacklist:{jti}`), JTI activo por usuario (`current_jti:{userId}`).
- **Cache Service ↔ Qdrant:** búsqueda vectorial por similitud coseno y upsert de vectores.
- **SQL Executor ↔ PostgreSQL:** pool de conexiones `pg` (máx. 10 conexiones).
- **Validation / Mod / Text-to-SQL → Groq API:** HTTP externo (HTTPS) para inferencia LLM (generación SQL, validación semántica, modificación y humanización de respuestas).

### 3.4 Integración con sistemas externos

| Sistema externo | Uso | Configuración |
|---|---|---|
| **Groq API** (Llama 4 Scout) | Generación de SQL, validación semántica, modificación de SQL | `GROQ_API_KEY`, `GROQ_MODEL` en `.env` |
| **HuggingFace Hub** | Descarga del modelo `all-mpnet-base-v2` en primer arranque | Caché persistida en volumen Docker `huggingface_cache` |

---

## 4. Detalle del Estilo Arquitectónico

### 4.1 Arquitectura en Capas

Se aplica **Clean Architecture** selectivamente en los dos servicios con mayor complejidad de dominio:

**Auth Service:**
```
Capa de Presentación  →  AuthController (HTTP endpoints)
Capa de Aplicación    →  AuthService (casos de uso: register, login, refresh, logout)
Capa de Dominio       →  User, RefreshToken (entidades TypeORM)
Capa de Infraestructura → PostgreSQL (TypeORM), Redis (ioredis), JWT (passport-jwt)
```

**Saga Orchestrator:**
```
Capa de Presentación  →  SagaController (@EventPattern Kafka)
Capa de Aplicación    →  SagaService (máquina de estados)
Capa de Dominio       →  SagaDecisionEngine (regla: score ≥ 0.85 → validar / < 0.85 → generar)
Capa de Infraestructura → Redis (estado), Kafka (eventos)
```

Los demás servicios siguen una arquitectura simplificada de **dos capas** (Controller + Service) dado que son adaptadores delgados sin lógica de dominio compleja.

### 4.2 Arquitectura de Microservicios

Cada microservicio cumple los principios:

- **Responsabilidad única:** un servicio = una capacidad de negocio.
- **Despliegue independiente:** cada servicio tiene su propia imagen Docker construida desde el mismo `Dockerfile` con `ARG APP`.
- **Base de datos por servicio:** Auth Service tiene acceso exclusivo a las tablas `users` y `refresh_tokens`. SQL Executor tiene acceso a las tablas de negocio. No existe acceso cruzado entre servicios a la misma base de datos.
- **Sin acoplamiento de implementación:** los servicios se comunican solo por contratos (DTOs en `@app/kafka-events`), nunca por imports directos entre apps.

**Estructura del monorepo NestJS:**
```
text-to-sql/
├── apps/
│   ├── api-gateway/
│   ├── auth-service/
│   ├── saga-orchestrator/
│   ├── cache-service/
│   ├── semantic-validation-service/
│   ├── sql-mod-service/
│   ├── sql-executor-service/
│   └── text-to-sql-service/
├── libs/
│   ├── common/          # KAFKA_TOPICS, SagaState
│   └── kafka-events/    # DTOs compartidos
└── embedding-service/   # Servicio Python independiente
```

### 4.3 Arquitectura basada en Eventos

**Patrón Saga con Orquestación:**

La saga para procesar una pregunta tiene los siguientes estados definidos en `SagaState`:

```
RECEIVED → COMPUTING_EMBEDDING → SEARCHING_CACHE
                                        │
                    ┌───────────────────┼───────────────────┐
               rol=VENDEDOR       score ≥ 0.85         score < 0.85
               (bypass cache)          │                    │
                    │         VALIDATING_SEMANTIC    GENERATING_SQL
                    │                  │                    │
                    │           is_similar=true       EXECUTING_SQL
                    │                  │                    │
                    │          MODIFYING_SQL           HUMANIZING
                    │                  │                    │
                    └──────► EXECUTING_SQL ◄───────┐  COMPLETED / FAILED
                                  │                │
                              HUMANIZING ──────────┘
                                  │
                              COMPLETED / FAILED
```

> **Bypass de caché para vendedor:** cuando el rol es `vendedor`, el orquestador salta la búsqueda en caché y va directamente a `GENERATING_SQL`. Esto garantiza que el SQL siempre incluya el filtro `WHERE o.vendedor_id = '{userId}'` generado para ese usuario específico, evitando que un SQL cacheado de otro usuario se devuelva a un vendedor diferente.

**Estado persistido en Redis** con TTL configurable (`SAGA_TTL_SECONDS`, por defecto 600s):
```json
{
  "state": "COMPUTING_EMBEDDING",
  "request_id": "uuid-del-request",
  "user_id": "uuid-del-usuario"
}
```

**Resultado final en Redis** con TTL configurable (`RESULT_TTL_SECONDS`, por defecto 300s):
```json
{
  "user_id": "...",
  "question": "...",
  "sql_query": "SELECT ...",
  "source": "generated | modified",
  "columns": ["col1", "col2"],
  "rows": [[val1, val2]],
  "row_count": 42,
  "execution_time_ms": 123,
  "natural_language_response": "Se encontraron 42 pedidos realizados en mayo de 2026...",
  "completed_at": "2026-05-15T..."
}
```

---

## 5. Seguridad

### 5.1 Autenticación y autorización

**Autenticación:**
- Basada en **JWT (JSON Web Tokens)** con algoritmo HS256.
- Access token con TTL de 1 hora (`JWT_EXPIRES_IN=1h`).
- Refresh token UUID almacenado hasheado en PostgreSQL con TTL de 7 días.
- Al emitir un nuevo token (login/refresh), el token anterior del mismo usuario es **automáticamente invalidado** mediante blacklist en Redis.

**Flujo de invalidación de tokens:**
```
issueTokens(user)
  │
  ├─ Lee current_jti:{userId} de Redis
  │    └─ Si existe → añade a blacklist:{jti} con TTL residual del token
  │
  ├─ Guarda current_jti:{userId} = nuevo JTI (TTL = duración del token)
  │
  └─ Devuelve nuevo access_token
```

**Validación de JWT en cada request:**
- `passport-jwt` extrae el token del header `Authorization: Bearer`.
- Se verifica que el `jti` no esté en `blacklist:{jti}` en Redis.
- El payload decodificado expone `userId`, `email` y `roles` al controlador.

**Logout explícito:**
- Calcula el TTL residual del token (`exp - now`) y añade el `jti` a la blacklist de Redis.
- También puede invalidarse implícitamente al hacer nuevo login.

**Autorización — Control de Acceso Basado en Roles (RBAC):**

El sistema implementa tres roles con permisos diferenciados:

| Rol | Descripción | Endpoints permitidos |
|---|---|---|
| `admin` | Administrador del sistema | Solo `/auth/register` (crear usuarios) |
| `gerente` | Acceso total a datos de ventas | `/process`, `/result` — ve todos los datos |
| `vendedor` | Acceso restringido a sus propias ventas | `/process`, `/result` — solo sus órdenes |

**Mecanismo de autorización en el API Gateway:**
1. `JwtAuthGuard` valida el JWT y popula `req.user` con `{ userId, email, roles }`.
2. `RolesGuard` verifica que `req.user.roles` contenga al menos uno de los roles declarados con `@Roles(...)`.
3. Si la validación falla → HTTP 403 con mensaje `"No tienes permiso para realizar esta acción."`.

**Bootstrap del primer administrador:**
```
POST /api/v1/auth/register  (sin JWT)
  │
  ├─ auth-service: SELECT COUNT(*) FROM users
  │    └─ Si count === 0 → asigna rol 'admin' automáticamente
  │    └─ Si count > 0  → requiere JWT con rol 'admin'
  │
  └─ Crea el usuario con el rol correspondiente
```

**Filtrado de datos para vendedor (aplicado en dos capas):**

- **Capa 1 — Generación de SQL:** el prompt al LLM incluye la instrucción obligatoria de agregar `WHERE o.vendedor_id = '{userId}'` en toda consulta sobre `orders`.
- **Capa 2 — Ejecución:** el `sql-executor-service` valida que el SQL contenga `vendedor_id = '{userId}'` antes de ejecutarlo. Si no, rechaza la consulta con HTTP 403.

**Usuarios semilla disponibles (para desarrollo):**

| Email | Contraseña | Rol |
|---|---|---|
| `tito@email.com` | `Admin1234` | admin |
| `gerente@empresa.com` | `Gerente1234` | gerente |
| `vendedor1@empresa.com` | `Vendedor1234` | vendedor (Carlos) |
| `vendedor2@empresa.com` | `Vendedor1234` | vendedor (Lucía) |

### 5.2 Gestión de secretos y cifrado

| Secreto | Mecanismo | Almacenamiento |
|---|---|---|
| `JWT_SECRET` | Variable de entorno en `.env` | No versionado en git |
| `JWT_REFRESH_SECRET` | Variable de entorno en `.env` | No versionado en git |
| `POSTGRES_PASSWORD` | Variable de entorno en `.env` | No versionado en git |
| `GROQ_API_KEY` | Variable de entorno en `.env` | No versionado en git |
| Contraseñas de usuario | Hash bcryptjs con salt factor 12 | PostgreSQL (`password_hash`) |
| Refresh tokens | Hash bcryptjs con salt factor 10 | PostgreSQL (`token_hash`) |

### 5.3 Políticas de acceso

- **Rate limiting:** el API Gateway aplica un límite configurable (`RATE_LIMIT_TTL`, `RATE_LIMIT_MAX`, por defecto 30 requests/60s) mediante `@nestjs/throttler`.
- **Aislamiento de red:** todos los servicios están en la red Docker `text-to-sql-network`. Solo el API Gateway expone puertos al host.
- **Auth Service:** accesible únicamente dentro de la red Docker interna (puerto 8010 no expuesto al exterior).
- **Base de datos:** PostgreSQL y Redis solo accesibles dentro de la red Docker.
- **Whitelist de campos:** `ValidationPipe` con `whitelist: true` en el API Gateway rechaza campos no declarados en los DTOs.

**Seguridad de consultas SQL — doble capa:**

| Capa | Dónde | Mecanismo | Qué bloquea |
|---|---|---|---|
| 1ª — Prompt LLM | `text-to-sql-service` y `sql-mod-service` | Instrucción explícita en el prompt: "SOLO SELECT, PROHIBIDO DELETE/UPDATE/INSERT/..." | Evita que el LLM genere SQL destructivo |
| 2ª — Regex pre-ejecución | `sql-executor-service` | `FORBIDDEN_PATTERN = /^\s*(delete\|update\|insert\|drop\|truncate\|alter\|...)\b/i` | Bloquea cualquier SQL no-SELECT antes de tocar la BD |
| 3ª — Filtro RBAC | `sql-executor-service` | Valida que vendedores incluyan `vendedor_id = '{userId}'` | Previene que un vendedor vea órdenes de otro |

**Respuestas de error amigables para el cliente Flutter:**

Cuando la saga falla (por SQL prohibido, violación RBAC u otro error), el gateway devuelve:
```json
{ "request_id": "...", "status": "failed", "message": "Mensaje legible para el usuario" }
```
Nunca se exponen stack traces, mensajes internos ni estructuras de BD al cliente.

---

## 6. Escalabilidad y Rendimiento

### 6.1 Estrategias de escalabilidad

- **Escalado horizontal de consumidores Kafka:** cada servicio puede tener múltiples instancias en el mismo consumer group. Kafka distribuye las particiones automáticamente entre las instancias.
- **Caché semántico:** las preguntas similares (cosine similarity ≥ 0.85) reutilizan el SQL existente, evitando llamadas al LLM. Reduce latencia de ~3-5s (generación) a ~200ms (búsqueda en Qdrant).
- **Pool de conexiones PostgreSQL:** el SQL Executor usa un pool de 10 conexiones para atender múltiples ejecuciones concurrentes.
- **Estado efímero en Redis:** las sagas con TTL 10 minutos liberan memoria automáticamente, sin acumulación.

### 6.2 Balanceo de carga

En el entorno actual (Docker Compose para desarrollo):
- No hay balanceo de carga explícito.

En producción (recomendado):
- **Nginx o Traefik** como reverse proxy delante del API Gateway.
- **Múltiples réplicas** de cada servicio NestJS como consumers Kafka en el mismo group ID.
- **Kafka particionado** (mínimo 3 particiones por tópico en producción) para distribuir carga.

### 6.3 Tolerancia a fallos y alta disponibilidad

| Mecanismo | Implementación |
|---|---|
| **Reinicio automático** | `restart: unless-stopped` en todos los servicios en docker-compose |
| **Dead Letter Queues** | Tópicos `dlq.*` definidos para capturar mensajes que fallan el procesamiento |
| **Idempotencia** | Cada comando incluye `correlation_id` único para identificar y deduplicar |
| **TTL en sagas** | Si un servicio falla y no responde, la saga expira automáticamente (600s) |
| **Pool de conexiones** | El executor libera conexiones al pool aunque la query falle (bloque `finally`) |
| **Fallback LLM** | Si el LLM devuelve JSON no parseable, el servicio retorna SQL de fallback en lugar de fallar |

---

## 7. DevOps y Despliegue

### 7.1 Estrategia de CI/CD

Actualmente el proyecto no tiene pipeline CI/CD automatizado. Se recomienda implementar:

```
git push → GitHub Actions
    │
    ├─ npm run lint
    ├─ npm run build (todos los servicios)
    ├─ docker-compose build (build de imágenes)
    └─ docker-compose up (smoke tests)
```

### 7.2 Infraestructura como código

Todo el entorno de ejecución está definido en:

| Archivo | Propósito |
|---|---|
| `Dockerfile` | Imagen multi-stage para todos los servicios NestJS. Usa `ARG APP` para seleccionar el servicio |
| `embedding-service/Dockerfile` | Imagen Python 3.11-slim para el servicio de embeddings |
| `docker-compose.yml` | Define los 16 servicios, redes, volúmenes y variables de entorno |
| `.env` | Variables sensibles (no versionado). Ver `.env.example` como referencia |
| `nest-cli.json` | Configuración del monorepo NestJS con `webpack: true` |
| `postgres/init/01_business.sql` | Esquema de tablas de negocio (`customers`, `products`, `orders` con columna `vendedor_id UUID`, `order_items`) + datos de muestra con 10 órdenes asignadas a vendedores con UUIDs fijos |
| `postgres/init/02_auth.sql` | Esquema de autenticación (`users` con columna `roles TEXT[]`, `refresh_tokens`) + 4 usuarios semilla con UUIDs fijos (tito/admin, gerente/gerente, vendedor1/vendedor, vendedor2/vendedor) |

**Build de imágenes NestJS:**
```bash
# Todas las imágenes comparten el mismo Dockerfile con ARG APP
docker-compose build api-gateway
docker-compose build auth-service
# ... o todos a la vez:
docker-compose build
```

### 7.3 Ambientes de despliegue

| Ambiente | Descripción | Comando |
|---|---|---|
| **Desarrollo local** | Docker Compose completo con hot-reload disponible | `docker-compose up -d` |
| **Producción** | No implementado aún — se recomienda Kubernetes o Docker Swarm | — |

**Puertos expuestos en desarrollo:**

| Servicio | Puerto host | Puerto interno |
|---|---|---|
| API Gateway | 8000 | 8000 |
| Kafka | 9092 | 9092 |
| Kafka UI | 8080 | 8080 |
| Redis | 6379 | 6379 |
| PostgreSQL | 5432 | 5432 |
| pgAdmin | 5200 | 80 |
| Qdrant REST | 6335 | 6333 |
| Qdrant gRPC | 6336 | 6334 |

> **Nota:** Los puertos de Qdrant están desplazados (6335/6336 en host) para evitar conflicto con una instalación preexistente en el puerto 6333. Los servicios internos usan el puerto 6333 (sin cambio).

---

## 8. Calidad y Mantenibilidad

### 8.1 Estrategias de pruebas

El proyecto está configurado para pruebas con Jest (`ts-jest`):

```json
"jest": {
  "testRegex": ".*\\.spec\\.ts$",
  "transform": { "^.+\\.(t|j)s$": "ts-jest" }
}
```

**Pruebas recomendadas por capa:**

| Tipo | Qué probar | Herramienta |
|---|---|---|
| Unitarias | `SagaDecisionEngine` (lógica de umbral), `AuthService` (hash, tokens) | Jest + mocks |
| Integración | Flujo completo POST → polling → resultado | Jest + Testcontainers |
| Contrato | DTOs de Kafka (compatibilidad entre producer/consumer) | Jest |
| E2E | API Gateway endpoints con JWT real | Supertest |

### 8.2 Observabilidad

**Logging actual:**
- Todos los servicios NestJS usan el logger de NestJS (nivel INFO por defecto).
- El servicio Python usa `logging.basicConfig` con `PYTHONUNBUFFERED=1` para salida inmediata.
- Los logs son visibles via `docker-compose logs <servicio>`.

**Monitoreo disponible:**
- **Kafka UI** (`http://localhost:8080`): visualización de tópicos, mensajes, consumer groups y lag.
- **pgAdmin** (`http://localhost:5200`): consultas directas a PostgreSQL, monitoreo de tablas.
- **Qdrant Dashboard** (`http://localhost:6335/dashboard`): colecciones, vectores, estadísticas de búsqueda.

**Observabilidad recomendada para producción:**
- **Métricas:** Prometheus + Grafana (exportar métricas de NestJS con `@willsoto/nestjs-prometheus`).
- **Trazas:** OpenTelemetry con Jaeger para trazar el flujo completo de una saga entre servicios.
- **Logs centralizados:** ELK Stack (Elasticsearch + Logstash + Kibana) o Loki + Grafana.

### 8.3 Gestión de deuda técnica

| Ítem | Prioridad | Descripción |
|---|---|---|
| Tests unitarios | Alta | No existen tests implementados actualmente |
| CI/CD pipeline | Alta | No hay automatización de build/deploy |
| Variables de entorno tipadas | Media | Usar `@nestjs/config` con validación Joi/Zod en lugar de `process.env` directo |
| Producción de Kafka | Media | Aumentar particiones a 3+ y configurar replicación en entorno productivo |
| Secrets management | Alta | Reemplazar `.env` por HashiCorp Vault o AWS Secrets Manager en producción |
| Multi-device login | Baja | Actualmente un nuevo login invalida todos los tokens anteriores del usuario |
| Schema de BD dinámico | Media | El esquema SQL en los prompts LLM está hardcodeado; considerar cargarlo desde la BD |
| Validación vendedor_id con parametrización | Media | La validación actual usa `includes()` sobre el string SQL; una solución más robusta usaría `pg` con parámetros posicionales (`$1`) para evitar falsos negativos por formato |
| RBAC en caché semántico | Media | El caché almacena un vector por pregunta sin tener en cuenta el rol; si se activa caché para vendedor en el futuro, el vector debe incluir el `user_id` en la clave de búsqueda |
| Gestión de roles por admin vía API | Baja | Actualmente no hay endpoint para cambiar el rol de un usuario existente sin acceder directamente a la BD |

---

## 9. Anexos y Referencias

### 9.1 Glosario

| Término | Definición |
|---|---|
| **Saga** | Patrón de transacciones distribuidas que coordina múltiples servicios mediante eventos. En este sistema, cada pregunta del usuario genera una saga. |
| **Orquestación** | Estilo de saga donde un componente central (orquestador) decide qué servicio ejecutar en cada paso. |
| **Embedding** | Representación vectorial de texto en un espacio de alta dimensión (768 dims) que captura el significado semántico. |
| **Caché semántico** | Sistema que reutiliza resultados previos cuando una nueva pregunta es semánticamente similar (no idéntica) a una ya procesada. |
| **Similitud coseno** | Métrica que mide el ángulo entre dos vectores en el espacio semántico. Valores cercanos a 1.0 indican alta similitud. |
| **JTI** | JWT ID — identificador único de un token JWT, usado para revocación individual. |
| **Blacklist** | Lista en Redis de JTIs de tokens revocados antes de su expiración natural. |
| **DLQ** | Dead Letter Queue — tópico Kafka donde se envían mensajes que no pudieron ser procesados correctamente. |
| **KRaft** | Modo de Kafka que elimina la dependencia de Zookeeper usando el protocolo Raft para el consenso del clúster. |
| **LLM** | Large Language Model — modelo de lenguaje grande. En este sistema: Llama 4 Scout via Groq API. |
| **Polling** | Patrón donde el cliente consulta periódicamente el estado de una operación asíncrona. |
| **request_id** | UUID que identifica una solicitud del usuario. Se devuelve en el POST y se usa en el GET de polling. |
| **correlation_id** | UUID interno de la saga, diferente del request_id. Vincula todos los eventos del pipeline de una misma solicitud. |
| **Humanización** | Paso final del pipeline que convierte los datos tabulares devueltos por PostgreSQL en una respuesta en lenguaje natural comprensible para el usuario, usando el LLM. |
| **RBAC** | Role-Based Access Control — modelo de control de acceso donde los permisos se asignan a roles (no a usuarios individuales). En este sistema: `admin`, `gerente`, `vendedor`. |
| **vendedor_id** | Columna UUID en la tabla `orders` que referencia al usuario vendedor que gestionó esa orden. Clave para el filtrado de datos por rol `vendedor`. |
| **Role** | Enum TypeScript (`@app/common`) con los valores `ADMIN`, `GERENTE`, `VENDEDOR`. Propagado en todos los DTOs del pipeline como `user_role: string`. |
| **Bootstrap admin** | Mecanismo que auto-asigna el rol `admin` al primer usuario registrado en el sistema, cuando no existe ningún usuario previo. Evita la dependencia circular de necesitar un admin para crear el primer admin. |
| **Cache bypass** | Comportamiento del orquestador para el rol `vendedor`: omite la búsqueda en el caché semántico y genera SQL directamente, garantizando que el filtro `vendedor_id` siempre esté presente. |
| **FORBIDDEN_PATTERN** | Expresión regular en `sql-executor-service` que bloquea cualquier sentencia SQL que no sea `SELECT` antes de que llegue a PostgreSQL. Segunda capa de defensa contra SQL destructivo. |

### 9.2 Referencias y normativas

| Referencia | URL / Fuente |
|---|---|
| NestJS Documentation | https://docs.nestjs.com |
| Apache Kafka Documentation | https://kafka.apache.org/documentation |
| Qdrant Documentation | https://qdrant.tech/documentation |
| Sentence Transformers | https://www.sbert.net |
| Groq API | https://console.groq.com/docs |
| Patrón Saga | Richardson, C. — "Microservices Patterns" (2018) |
| JWT RFC 7519 | https://datatracker.ietf.org/doc/html/rfc7519 |
| OWASP Top 10 | https://owasp.org/www-project-top-ten |

### 9.3 Documentación técnica relacionada

| Documento | Ubicación | Descripción |
|---|---|---|
| Variables de entorno | `.env` (local, no versionado) | Todas las variables de configuración del sistema |
| Esquema de base de datos | `postgres/init/01_business.sql` | Tablas de negocio: customers, products, orders (con vendedor_id), order_items + datos semilla |
| Esquema de autenticación | `postgres/init/02_auth.sql` | Tablas: users, refresh_tokens + 4 usuarios semilla con UUIDs fijos |
| Tópicos Kafka | `libs/common/src/kafka-topics.constants.ts` | Constantes de todos los tópicos del sistema |
| Enum de roles | `libs/common/src/roles.enum.ts` | Definición de `Role.ADMIN`, `Role.GERENTE`, `Role.VENDEDOR` |
| DTOs del pipeline | `libs/kafka-events/src/` | Contratos de mensajes entre servicios (todos incluyen `user_role`) |
| Guards de autorización | `apps/api-gateway/src/auth/roles.guard.ts` | `RolesGuard` + decorador `@Roles()` |
| Docker Compose | `docker-compose.yml` | Definición completa de todos los servicios y su configuración |
