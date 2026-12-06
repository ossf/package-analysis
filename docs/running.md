# Running Package Analysis

Package Analysis can be run as a one-shot analysis, a queue-driven worker, a complete local end-to-end pipeline, or a scheduler deployed with Kubernetes. The components share the configuration environment variables described in the [README](../README.md#configuration).

## Build container images

The analysis and scheduler images can be built independently:

```sh
make build/image/analysis
make build/image/scheduler
```

The analysis container uses nested containers and requires the privileges described in [Local Analysis](../README.md#local-analysis).

## Analyze one package

The `analyze` command is the one-shot entry point. The container wrapper is the recommended way to run it locally:

```sh
scripts/run_analysis.sh -ecosystem pypi -package Django
```

Use a specific version with `-version 4.1.3`, or analyze a local archive with `-local /path/to/test.whl`. To inspect the generated container command without running it, add `-dryrun`.

Run the following command to see all supported `analyze` flags:

```sh
go run ./cmd/analyze -help
```

## Run a worker

The `worker` command receives package-analysis jobs from a subscription rather than analyzing one package. Configure `OSSMALWARE_WORKER_SUBSCRIPTION` and the result-bucket variables, then run the worker image:

```sh
docker run --rm --privileged \
  --env-file <environment-file> \
  gcr.io/ossf-malware-analysis/analysis:latest
```

The image entrypoint is `/usr/local/bin/worker`. The [end-to-end Compose configuration](../configs/e2e/docker-compose.yml) contains a working example of the worker environment, including Kafka and result storage.

## Run the complete local pipeline

The end-to-end test targets start Package Feeds, Kafka, the scheduler, an analysis worker, and S3-compatible result storage:

```sh
make e2e_test_build
make e2e_test_start
```

The start target prints the result-store URL and credentials. Stop the pipeline when finished:

```sh
make e2e_test_stop
```

Use `make e2e_test_logs_all`, `make e2e_test_logs_feeds`, `make e2e_test_logs_scheduler`, or `make e2e_test_logs_analysis` to inspect logs.

## Run the scheduler

The scheduler consumes Package Feeds notifications and publishes analysis jobs for workers. Its required topics are configured with `OSSMALWARE_SUBSCRIPTION_URL` and `OSSMALWARE_WORKER_TOPIC`; see the [scheduler overview](../cmd/scheduler/README.md) for its Kubernetes deployment with `ko`.

For a production deployment, run the scheduler and worker against the same Pub/Sub-compatible infrastructure and configure durable result buckets. The Compose file is intended for local end-to-end testing, not as a production deployment.
