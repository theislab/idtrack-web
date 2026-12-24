How to use an answer well, and what this server takes.
also: limits, limitations

## Reading an answer with care {#care}
also: reliable, confidence, sure, how sure, check, wrong, mistakes, caveats

- Give the release a name was written at. Without it, IDTrack reads the name as today's.
- Keep every gene of a [[tie]], or choose by what your data measured.
- An [[inferred link]] is marked as one. Look at the place or the identifier it rests on, or switch such links off.
- Take one organism at a time.

The [documentation of the Python package](idtrack:limitations.html) goes into detail.

## What this server takes {#server}
also: how many, maximum, how long a list, size limit, too many, quota, slow, timeout

On the pages a list can have 100 000 identifiers, and so can each of two lists to join. What is too long for one request goes in parts, and the page waits where the server asks it to.

One request to the API converts {limit:batch_max} identifiers, dates {limit:dating_max}, or joins two lists of {limit:join_max} each. The search for one identifier ends after {limit:search_seconds} or {limit:search_states} steps, whichever comes first, and a whole request after {limit:request_seconds}.

How often one address may ask is limited too. Requests that search, a minute: {limit:rate_per_minute}. Search time, a minute: {limit:rate_search_seconds}. Beyond either, the answer is `429` and says how many seconds to wait. The guide has [all limits](/docs/api#limits), and the API gives [those of this server](/docs/api/reference/limits).

## Browsers {#browsers}
also: supported browsers, Chrome, Firefox, Safari, Edge, phone, mobile

The pages work in Chrome and Edge from version 117, in Firefox from 129 and in Safari from 17.5, on a computer and on a phone.

## Data and versions {#data}
also: updates, new release, how often, up to date, version, changelog, change log

The site, the API and the Python package carry one version number. Every answer names it with the digest of the graph, and [the page of each organism](/organisms/homo_sapiens) says when its graph was built and from which releases. A new release of Ensembl comes as a new graph with a digest of its own.
