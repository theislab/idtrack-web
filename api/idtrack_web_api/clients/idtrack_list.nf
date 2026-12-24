// Convert lists of gene identifiers with IDTrack in a Nextflow pipeline: one table per list.
//
// Put idtrack_list.py, from the same address as this file, into the pipeline's folder bin/ and make it executable.
//
//   include { IDTRACK_LIST } from './idtrack_list'
//
//   workflow {
//       IDTRACK_LIST(Channel.fromPath('lists/*.txt'), '--to-database "HGNC Symbol"')
//   }
//
// The second input holds the options of idtrack_list.py as a shell reads them. Without --from-release each list is dated
// from its identifiers; give it where you know it: '--to-database "HGNC Symbol" --from-release 84'. For the same tables
// next year add --to-release and --graph with what stands in the first lines of a table.
//
// Nextflow gives a repeated task a new folder, so the finished parts of a list stand in the folder idtrack_parts of the
// pipeline's work folder: a task that is retried or resumed goes on from them, where its container sees that folder.

process IDTRACK_LIST {
    tag "${list.name}"
    conda 'conda-forge::python=3.13.7'
    container 'python:3.13.7'
    errorStrategy { task.exitStatus == 75 ? 'retry' : 'finish' }  // 75: the same command may do later
    maxRetries 3
    maxForks 1  // one list at a time: the server's allowance is one per address

    input:
    path list
    val options

    output:
    path "${list.name}.idtrack.tsv"

    script:
    """
    idtrack_list.py ${list} ${list}.idtrack.tsv --parts '${workflow.workDir}/idtrack_parts' ${options}
    """
}
