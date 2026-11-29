# Redfish — Management Service Protocol and Data Model

Living document.

Related pages: [Redfish implementations in OpenBMC](implementations.md) · [DMTF Specifications](../DMTF-Specifications.md#redfish) · [MCTP](../MCTP-Framework.md) · [PLDM](../PLDM-Framework.md) · [SPDM](../SPDM-Framework.md).

## Contents

- [Abstract](#abstract)
- [Standards and scope](#standards-and-scope)
- [Service and resource graph](#service-and-resource-graph)
- [Representations and metadata](#representations-and-metadata)
- [HTTP operations](#http-operations)
- [Request and response flow](#request-and-response-flow)
- [Asynchronous operations and tasks](#asynchronous-operations-and-tasks)
- [Events and subscriptions](#events-and-subscriptions)
- [Authentication and security](#authentication-and-security)
- [Error reporting](#error-reporting)
- [Versioning, profiles, and qualification](#versioning-profiles-and-qualification)
- [Relationship to OpenBMC](#relationship-to-openbmc)
- [Related pages](#related-pages)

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

Redfish uses HTTP semantics and OData conventions to expose a discoverable graph of typed resources. The standard defines the external contract; it does not prescribe a daemon, database, hardware bus, operating system, or internal service architecture. The exact revisions supported by a product must be established from its implementation and qualification evidence.

## Service and resource graph

A Redfish service has a well-known root URI, commonly `/redfish/v1/`. Clients begin there and follow links in the returned JSON rather than assuming that every optional collection or resource exists at a particular path.

The Service Root advertises links to major service resources such as Systems, Chassis, Managers, SessionService, EventService, TaskService, and other collections supported by that service. An advertised link is a discovery result, not a guarantee that every operation or optional property defined by the schema is implemented.

Resources form a graph:

- A resource is identified by its `@odata.id` URI and describes its type with `@odata.type`.
- Properties describe state and configuration; links connect the resource to related resources and collections.
- A collection contains `Members` and can report `Members@odata.count`. A paged collection can provide `Members@odata.nextLink`.
- `Actions` expose operations that are not simple property updates. Action targets and parameters are defined by the resource schema.
- The `Oem` property is the extension point for vendor-specific data and actions. OEM extensions should not change the meaning of standard properties.

Clients should discover paths and action targets from representations and use schema-defined properties. URI conventions alone do not establish that a resource exists or that a given method is allowed.

## Representations and metadata

Redfish responses use JSON representations with OData annotations. Common annotations include:

| Annotation | Meaning |
|:--|:--|
| `@odata.id` | URI identifying the resource |
| `@odata.type` | Schema type of the representation |
| `@odata.context` | Metadata context for the representation |
| `@odata.etag` | Entity tag when supplied by the service |
| `@odata.nextLink` | Continuation URI for a paginated collection |

The `RedfishVersion` property at the Service Root identifies the Redfish version reported by the service. It does not by itself prove support for every schema, resource, action, or protocol feature associated with that release. Schema versions and per-resource capabilities remain relevant.

## HTTP operations

Redfish uses standard HTTP methods, subject to the operations supported by each resource and the caller's authorization:

| Method | Typical use |
|:--|:--|
| `GET` | Read a resource, collection, or schema/registry endpoint |
| `POST` | Create a resource in a collection, create a session or event subscription, or invoke an action |
| `PATCH` | Update writable properties on a resource |
| `DELETE` | Remove a deletable resource such as a session or event subscription |

Not every resource supports every method. Clients must inspect the schema, action targets, allowable values, and returned messages rather than assuming a generic CRUD contract.

An action is invoked with `POST` to its advertised target and a JSON object containing the defined parameters. The service validates the request and reports success, accepted asynchronous work, or a structured error. A property update is not equivalent to an action: actions represent operations with explicit targets and parameters.

## Request and response flow

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Redfish Service
    C->>S: GET /redfish/v1/
    S-->>C: 200 Service Root and links
    C->>S: GET discovered resource URI
    S-->>C: 200 JSON resource
    C->>S: POST action target with parameters
    alt operation completes immediately
        S-->>C: 200/204 result
    else operation continues asynchronously
        S-->>C: 202 Accepted and task monitor
        C->>S: GET task monitor
        S-->>C: task state and completion result
    end
```

Exact response codes and headers depend on the operation and the standard's requirements for that operation.

## Asynchronous operations and tasks

Operations that cannot finish within the request may return `202 Accepted` and a task monitor location. The client follows the monitor and observes the task state until completion or failure. A Task resource can expose progress and a terminal result; a task monitor is an operation-status interface and should not be treated as the original resource.

Clients should honor the service's response headers and task state, handle timeout and cancellation behavior as documented, and avoid reissuing a non-idempotent action merely because its initial response was delayed.

## Events and subscriptions

The EventService provides discovery and subscription resources. A client creates a subscription with the service-defined destination, event filters, and delivery options; the service later sends event notifications to that destination. Subscription creation, event delivery, retry behavior, and deletion are separate lifecycle steps.

An event notification reports an observed change or occurrence; it is not a replacement for reading the current resource. Consumers should tolerate duplicate or delayed notifications and re-read the linked resource when authoritative current state is needed. The service and client must protect the callback path and subscription credentials according to their deployment's security policy.

## Authentication and security

Redfish deployments use HTTPS and an implementation-supported authentication mechanism. Session-based access commonly creates a session through SessionService and returns a token in the `X-Auth-Token` response header; subsequent requests present the token. Other mechanisms and policy details are implementation- and deployment-dependent.

Authentication establishes a caller identity; authorization determines whether that identity can read or mutate a resource or invoke an action. Implementations should apply privilege requirements at each route, protect credentials and tokens in transit, constrain session lifetime, and avoid exposing sensitive operations through overly broad access rules.

Redfish is a management API, not an implicit authorization boundary between every internal subsystem. A resource's presence does not make all of its properties writable, and an OEM action must be reviewed as carefully as a standard operation.

## Error reporting

On failure, a Redfish service returns an HTTP status and a Redfish error representation. The body commonly contains an `error` object with a message and `@Message.ExtendedInfo` entries. Message registries give stable identifiers and human-readable text for conditions such as invalid parameters, unsupported values, authorization failures, and internal errors.

Clients should use status codes and message identifiers for control flow, not parse localized message text. Services should return actionable, schema-consistent errors and avoid leaking internal implementation details.

## Versioning, profiles, and qualification

Redfish specifications and schema bundles evolve independently. A service may implement a subset of a release's resources and properties, and optional features may depend on build configuration or platform services. Profiles can constrain a use case to a selected set of resources and behaviors; schema availability alone is not proof of profile compliance.

For qualification, test the exact service build and configuration against the required schemas, operations, authentication policy, error cases, and platform behavior. DMTF provides [Redfish tools and developer resources](https://redfish.dmtf.org/essentials); test results must be interpreted within each tool's documented scope.

## Relationship to OpenBMC

In OpenBMC, Redfish is the management-facing API. It is distinct from MCTP, PLDM, and SPDM, which define protocols for communication with devices or peers. An OpenBMC Redfish implementation may obtain state from D-Bus services and other local interfaces, but that mapping is an implementation choice, not a Redfish protocol requirement.

| Concern | Redfish boundary |
|:--|:--|
| Hardware and service state | Represented as standard or OEM Redfish properties and resources |
| Configuration and operations | Writable properties and advertised actions, gated by privilege and implementation policy |
| Device-side protocols | May be used behind the service; are not exposed as Redfish wire protocols by default |
| Product behavior | Depends on the bmcweb revision, build options, platform configuration, and available services |

## Related pages

- [Redfish implementations in OpenBMC](implementations.md)
- [DMTF Specifications](../DMTF-Specifications.md#redfish)
- [MCTP Framework](../MCTP-Framework.md), [PLDM Framework](../PLDM-Framework.md), and [SPDM Framework](../SPDM-Framework.md)
