# Redfish — Management Service Protocol and Data Model

Living document.

Related pages: [Redfish implementations in OpenBMC](implementations.md) · [DMTF Specifications](../DMTF-Specifications.md#redfish) · [MCTP](../MCTP-Framework.md) · [PLDM](../PLDM-Framework.md) · [SPDM](../SPDM-Framework.md).

## Contents

- [Abstract](#abstract)
- [Standards and scope](#standards-and-scope)
- [Service and resource graph](#service-and-resource-graph)
- [Representations and metadata](#representations-and-metadata)
- [HTTP operations](#http-operations)
- [Conditional requests and queries](#conditional-requests-and-queries)
- [Authentication and security](#authentication-and-security)
- [Request and response flow](#request-and-response-flow)
- [Asynchronous operations and tasks](#asynchronous-operations-and-tasks)
- [Events and subscriptions](#events-and-subscriptions)
- [Error reporting](#error-reporting)
- [Versioning, profiles, and qualification](#versioning-profiles-and-qualification)
- [Relationship to OpenBMC](#relationship-to-openbmc)

---

## Abstract

Redfish is a DMTF standard for discovering and managing systems through a resource-oriented service, usually accessed over HTTPS with JSON representations. It defines the service protocol, resource and schema model, standard operations, authentication mechanisms, asynchronous task patterns, event subscriptions, and common error reporting.

This page explains the protocol and its major design concepts. It does not claim that a particular bmcweb build implements every Redfish schema or passes a conformance suite. See [Redfish implementations in OpenBMC](implementations.md) for the bmcweb architecture.

## Standards and scope

| Document | Role |
|:--|:--|
| [DSP0266 — Redfish Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0266_1.25.0.pdf) | Service protocol and HTTP interface |
| [DSP0268 — Redfish Data Model Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0268_2026.2.pdf) | Common data model and resource behavior |
| [Redfish Schema Index](https://redfish.dmtf.org/redfish/schema_index) | JSON Schema, CSDL, and registry files |
| [Redfish Developer Essentials](https://redfish.dmtf.org/essentials) | DMTF's current specification, schema, and tooling entry point |

Redfish uses HTTP and conventions from the Open Data Protocol (OData) to expose a graph of typed resources. The standard defines the external API, not the software or hardware behind it.

## Service and resource graph

A Redfish 1.x service exposes its root at `/redfish/v1/`. Clients start there and follow links in the returned JSON instead of guessing resource IDs. The service root and the version discovery resource at `/redfish` are readable without authentication, as are the OData service document and metadata document at `/redfish/v1/odata` and `/redfish/v1/$metadata`.

The Service Root advertises links to major service resources such as Systems, Chassis, Managers, SessionService, EventService, TaskService, and other collections supported by that service. An advertised link is a discovery result, not a guarantee that every operation or optional property defined by the schema is implemented.

Resources form a graph:

- A resource is identified by its `@odata.id` URI and describes its type with `@odata.type`.
- Properties describe state and configuration; links connect the resource to related resources and collections.
- A retrieved resource collection includes <!--email_off--><code>Members@odata.count</code><!--/email_off-->, which reports the total even when the response is paged. Follow <!--email_off--><code>Members@odata.nextLink</code><!--/email_off--> when present to get the next page.
- `Actions` expose operations that are not simple property updates. Action targets and parameters are defined by the resource schema.
- Vendor extensions use `Oem` for resource properties, `Actions.Oem` for actions, and `Links.Oem` for links.

Clients should discover paths and action targets from representations and use schema-defined properties. URI conventions alone do not establish that a resource exists or that a given method is allowed.

## Representations and metadata

Redfish responses use JSON representations with OData annotations. Common annotations include:

| Annotation | Meaning |
|:--|:--|
| `@odata.id` | URI identifying the resource |
| `@odata.type` | Schema type of the representation |
| `@odata.context` | Metadata context for the representation |
| `@odata.etag` | Entity tag (ETag) identifying a version of the resource, when supplied |
| <!--email_off--><code>Members@odata.nextLink</code><!--/email_off--> | Continuation URI when more members remain |

The `$metadata` document uses the Common Schema Definition Language (CSDL) to describe OData types and reference schema documents. DMTF also publishes JSON Schema for validating JSON representations. Use the [Redfish Schema Index](https://redfish.dmtf.org/redfish/schema_index) to find the schema version advertised by `@odata.type`.

The `RedfishVersion` property at the Service Root identifies the Redfish version reported by the service. It does not by itself prove support for every schema, resource, action, or protocol feature associated with that release. Schema versions and per-resource capabilities remain relevant.

## HTTP operations

Redfish uses standard HTTP methods, subject to the operations supported by each resource and the caller's authorization:

| Method | Typical use | Service support |
|:--|:--|:--|
| `GET` | Read a resource, collection, or schema or registry endpoint | Required |
| `POST` | Create a resource, session, or subscription, or invoke an action | Required |
| `PATCH` | Update writable properties | Required |
| `DELETE` | Remove a deletable resource | Required |
| `PUT` | Replace a resource | Optional |
| `HEAD` | Retrieve response headers without a body | Optional |
| `OPTIONS` | Retrieve supported options, for example for a CORS preflight | Optional |

Not every resource supports every method. For unsupported methods, the service returns `405 Method Not Allowed` or `501 Not Implemented` as applicable. The `Allow` header identifies allowed methods on a 405 response. `OData-Version` identifies the OData protocol version, not the Redfish release.

An action is invoked with `POST` to its advertised target and a JSON object containing the defined parameters. The service validates the request and reports success, accepted asynchronous work, or a structured error. A property update is not equivalent to an action: actions represent operations with explicit targets and parameters.

Check `@Redfish.AllowableValues` and the advertised `@Redfish.ActionInfo` link, when present, for constraints on property values or action arguments. A resource with `@Redfish.Settings` can link to a separate settings resource for pending changes. Read the active resource to verify what has taken effect.

## Conditional requests and queries

When a resource provides an ETag, send it in `If-Match` on a supported update to avoid overwriting a concurrent change. For example, a GET on a discovered system resource might return the following excerpt. The URI and tag here are illustrative.

```http
HTTP/1.1 200 OK
Content-Type: application/json
ETag: "tag-from-get"

{"@odata.id":"/redfish/v1/Systems/example","AssetTag":"lab-17"}
```

If the service supports writing `AssetTag` on that resource, send the same tag with the update:

```http
PATCH /redfish/v1/Systems/example HTTP/1.1
Host: bmc.example
X-Auth-Token: <session-token>
Content-Type: application/json
If-Match: "tag-from-get"

{"AssetTag":"lab-42"}
```

If the tag no longer matches, the server can reject the update with `412 Precondition Failed`. Read the resource again before deciding whether to retry. On a read, `If-None-Match` lets the server return `304 Not Modified` when the tag still matches.

Check the Service Root's `ProtocolFeaturesSupported` before relying on optional queries. `$select` requests a subset of properties, `$expand` includes related resources, and `$filter` limits collection results. `$top` and `$skip` bound and offset a collection request. The Redfish `only` parameter requests the lone member instead of the collection when it contains exactly one member.

## Authentication and security

Redfish services must support HTTP Basic authentication over HTTPS and Redfish session login. Basic authentication does not require a separate session. To create a session, send credentials to the Sessions collection advertised by SessionService. A successful response returns `201 Created`, an `X-Auth-Token` for later requests, and a `Location` identifying the session resource. Delete that session when finished.

Authentication establishes identity. Authorization checks whether that identity can perform the operation. The Redfish privilege registry maps resource types and operations to required privileges. Roles assign privileges to users; DSP0266 defines three standard roles:

| Standard role | Assigned privileges |
|:--|:--|
| `Administrator` | `Login`, `ConfigureManager`, `ConfigureUsers`, `ConfigureComponents`, `ConfigureSelf` |
| `Operator` | `Login`, `ConfigureComponents`, `ConfigureSelf` |
| `ReadOnly` | `Login`, `ConfigureSelf` |

The presence of a resource or action does not give the caller permission to use it.

## Request and response flow

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Redfish Service
    C->>S: GET /redfish/v1/
    S-->>C: 200 Service Root and links
    C->>S: POST to discovered Sessions collection over HTTPS
    S-->>C: 201 Created, session Location and X-Auth-Token
    C->>S: GET discovered resource URI with token
    S-->>C: 200 JSON resource
    C->>S: POST advertised action target with token
    alt operation completes immediately
        S-->>C: 200, 201, or 204 depending on the action
    else operation continues asynchronously
        S-->>C: 202 Accepted and task monitor
        C->>S: GET task monitor with token
        S-->>C: 202 while running, then original operation result
    end
```

Exact response codes and headers depend on the operation and the standard's requirements for that operation.

## Asynchronous operations and tasks

An asynchronous operation returns `202 Accepted` and a task monitor URI in `Location`. Poll that URI with `GET`, honoring `Retry-After` if supplied. The monitor returns `202` while the operation runs. On completion, it returns the status, headers, and body the original operation would have returned synchronously. A separate Task resource reports state, progress, and messages. A monitor that is no longer retained can return `404` or `410`.

Clients should honor the service's response headers and task state, handle timeout and cancellation behavior as documented, and avoid reissuing a non-idempotent action merely because its initial response was delayed.

## Events and subscriptions

The EventService provides discovery and subscription resources. A client creates a subscription with the service-defined destination, event filters, and delivery options; the service later sends event notifications to that destination. Subscription creation, event delivery, retry behavior, and deletion are separate lifecycle steps.

An event notification reports an observed change or occurrence; it is not a replacement for reading the current resource. Consumers should tolerate duplicate or delayed notifications and re-read the linked resource when authoritative current state is needed. The service and client must protect the callback path and subscription credentials according to their deployment's security policy.

## Error reporting

On failure, a Redfish service returns an HTTP status and a Redfish error representation. The body commonly contains an `error` object with a message and `@Message.ExtendedInfo` entries. Message registries give stable identifiers and human-readable text for conditions such as invalid parameters, unsupported values, authorization failures, and internal errors.

Clients should use status codes and message identifiers for control flow, not parse localized message text. Services should return actionable, schema-consistent errors and avoid leaking internal implementation details.

## Versioning, profiles, and qualification

Redfish specifications and schema bundles evolve independently. A service may implement a subset of a release's resources and properties. A [Redfish interoperability profile (DSP0272)](https://www.dmtf.org/sites/default/files/standards/documents/DSP0272_1.6.0.pdf) narrows the contract to a selected set of resources and behaviors. Schema availability alone does not demonstrate profile compliance.

For qualification, test the exact service build and configuration against the required schemas, operations, authentication policy, error cases, and platform behavior. DMTF provides [Redfish tools and developer resources](https://redfish.dmtf.org/essentials); test results must be interpreted within each tool's documented scope.

## Relationship to OpenBMC

In OpenBMC, Redfish is the management-facing API. [MCTP](../MCTP-Framework.md) transports management messages, [PLDM](../PLDM-Framework.md) defines device management operations, and [SPDM](../SPDM-Framework.md) supports device authentication and measurements. [PLDM for Redfish Device Enablement (RDE)](../PLDM-Framework.md#4-bios-smbios-rde-and-file-transfer) defines a device-side protocol. It does not imply that bmcweb exposes an RDE route.

The [Redfish Host Interface (DSP0270)](https://www.dmtf.org/sites/default/files/standards/documents/DSP0270_1.3.1.pdf) defines how host software can discover and access a Redfish service through a host-facing interface. It is distinct from the external management network. Neither interface requires a specific backend: bmcweb often uses D-Bus, the message bus that connects OpenBMC services.

| Concern | Redfish boundary |
|:--|:--|
| Hardware and service state | Represented as standard or OEM Redfish properties and resources |
| Configuration and operations | Writable properties and advertised actions, gated by privilege and implementation policy |
| Device-side protocols | May be used behind the service; are not exposed as Redfish wire protocols by default |
| Product behavior | Depends on the bmcweb revision, build options, platform configuration, and available services |

Next: [How OpenBMC implements Redfish](implementations.md).
