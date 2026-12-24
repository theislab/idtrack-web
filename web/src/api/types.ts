// Names for the api's schemas (generated in ./schema.ts from api/openapi.json). Nothing here adds a field: the
// frontend reads the api's answers as the document describes them. A request's list is always an array here (the api also
// takes a single string for a list of one, `Listed`).
import type { components, operations } from "./schema.ts";

type Schemas = components["schemas"];

/** A request with its lists as arrays. */
type Listed<Request, Lists extends keyof Request> = Omit<Request, Lists> & Record<Lists, string[]>;

export type ConversionResult = Schemas["ConversionResult"];
export type Candidate = Schemas["Candidate"];
export type ExplainedPath = Schemas["ExplainedPath"];
export type PathNode = Schemas["PathNode"];
export type GenePlace = Schemas["GenePlace"];
export type PathStep = Schemas["PathStep"];
export type BatchRequest = Listed<Schemas["BatchRequest"], "identifiers">;
export type BatchResponse = Schemas["BatchResponse"];
export type GraphDescription = Schemas["GraphDescription"];
export type AssemblyDescription = Schemas["AssemblyDescription"];
export type OrganismsResponse = Schemas["OrganismsResponse"];
export type FinalDatabasesResponse = Schemas["FinalDatabasesResponse"];
export type DatabasesResponse = Schemas["DatabasesResponse"];
export type NamesNearResponse = Schemas["NamesNearResponse"];
export type GenesNamedResponse = Schemas["GenesNamedResponse"];
export type NameMatch = Schemas["NameMatch"];
export type GenesAroundResponse = Schemas["GenesAroundResponse"];
export type GeneAround = Schemas["GeneAround"];
export type GeneCalled = Schemas["GeneCalled"];
export type GeneEvent = Schemas["GeneEvent"];
export type NameAround = Schemas["NameAround"];
export type GeneLife = Schemas["GeneLife"];
export type GeneRuns = Schemas["GeneRuns"];
export type VersionResponse = Schemas["VersionResponse"];
export type GraphVersion = Schemas["GraphVersion"];
export type CrosswalkFileVersion = Schemas["CrosswalkFileVersion"];
export type CrosswalksResponse = Schemas["CrosswalksResponse"];
export type HealthResponse = Schemas["HealthResponse"];
export type ErrorBody = Schemas["ErrorBody"];
export type EachDatabaseResponse = Schemas["EachDatabaseResponse"];
export type EvidenceCheckResponse = Schemas["EvidenceCheckResponse"];
export type VocabularyResponse = Schemas["VocabularyResponse"];
export type ReleasesResponse = Schemas["ReleasesResponse"];
export type ReleaseDate = Schemas["ReleaseDate"];
export type ChangesResponse = Schemas["ChangesResponse"];
export type LimitsResponse = Schemas["LimitsResponse"];
export type StatusResponse = Schemas["StatusResponse"];
export type HistoryResponse = Schemas["HistoryResponse"];
export type LayersResponse = Schemas["LayersResponse"];
export type LineagesResponse = Schemas["LineagesResponse"];
export type DatingRequest = Listed<Schemas["DatingRequest"], "identifiers">;
export type GenesRequest = Listed<Schemas["GenesRequest"], "genes">;
export type GenesResponse = Schemas["GenesResponse"];
export type DatingResponse = Schemas["DatingResponse"];
export type Note = Schemas["Note"];
export type EvidenceRow = Schemas["EvidenceRow"];
export type SharedIdentifierCheck = Schemas["SharedIdentifierCheck"];
export type JoinRequest = Listed<Schemas["JoinRequest"], "a" | "b">;
export type JoinResponse = Schemas["JoinResponse"];
export type JoinRow = Schemas["JoinRow"];
export type JoinedIdentifier = Schemas["JoinedIdentifier"];
export type JoinSummary = Schemas["JoinSummary"];
export type JoinCount = Schemas["JoinCount"];

/** The query of one conversion, as the convert endpoint takes it. */
export type ConvertQuery = NonNullable<operations["convert"]["parameters"]["query"]>;
export type EvidenceCheckQuery = NonNullable<operations["verify_evidence"]["parameters"]["query"]>;
