// Names for the api's schemas (generated in ./schema.ts from api/openapi.json). Nothing here adds a field: the
// frontend reads the api's answers as the document describes them.
import type { components, operations } from "./schema";

type Schemas = components["schemas"];

export type ConversionResult = Schemas["ConversionResult"];
export type Candidate = Schemas["Candidate"];
export type ExplainedPath = Schemas["ExplainedPath"];
export type PathNode = Schemas["PathNode"];
export type GenePlace = Schemas["GenePlace"];
export type PathStep = Schemas["PathStep"];
export type BatchRequest = Schemas["BatchRequest"];
export type BatchResponse = Schemas["BatchResponse"];
export type GraphDescription = Schemas["GraphDescription"];
export type AssemblyDescription = Schemas["AssemblyDescription"];
export type OrganismsResponse = Schemas["OrganismsResponse"];
export type FinalDatabasesResponse = Schemas["FinalDatabasesResponse"];
export type DatabasesResponse = Schemas["DatabasesResponse"];
export type NamesResponse = Schemas["NamesResponse"];
export type NameMatch = Schemas["NameMatch"];
export type GeneLife = Schemas["GeneLife"];
export type VersionResponse = Schemas["VersionResponse"];
export type GraphVersion = Schemas["GraphVersion"];
export type CrosswalkFileVersion = Schemas["CrosswalkFileVersion"];
export type HealthResponse = Schemas["HealthResponse"];
export type ErrorBody = Schemas["ErrorBody"];
export type EachDatabaseResponse = Schemas["EachDatabaseResponse"];
export type EvidenceCheckResponse = Schemas["EvidenceCheckResponse"];
export type VocabularyResponse = Schemas["VocabularyResponse"];
export type ReleasesResponse = Schemas["ReleasesResponse"];
export type ReleaseDate = Schemas["ReleaseDate"];
export type LimitsResponse = Schemas["LimitsResponse"];
export type StatusResponse = Schemas["StatusResponse"];
export type ShowcaseResponse = Schemas["ShowcaseResponse"];
export type ShowcaseQueriesResponse = Schemas["ShowcaseQueriesResponse"];
export type ShowcaseQuery = Schemas["ShowcaseQuery"];
export type HistoryResponse = Schemas["HistoryResponse"];
export type LineagesResponse = Schemas["LineagesResponse"];
export type DatingRequest = Schemas["DatingRequest"];
export type DatingResponse = Schemas["DatingResponse"];
export type ListDate = Schemas["ListDate"];
export type Note = Schemas["Note"];
export type EvidenceRow = Schemas["EvidenceRow"];
export type SharedIdentifierCheck = Schemas["SharedIdentifierCheck"];
export type JoinRequest = Schemas["JoinRequest"];
export type JoinResponse = Schemas["JoinResponse"];
export type JoinReport = Schemas["JoinReportModel"];
export type JoinRow = Schemas["JoinRow"];
export type JoinSummary = Schemas["JoinSummary"];
export type JoinCount = Schemas["JoinCount"];

/** The query of one conversion, as the convert endpoint takes it. */
export type ConvertQuery = NonNullable<operations["convert"]["parameters"]["query"]>;
export type EvidenceCheckQuery = NonNullable<operations["verify_evidence"]["parameters"]["query"]>;
