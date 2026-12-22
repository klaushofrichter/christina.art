import { createApp } from './app';
import { appVersion } from './version';

const port = Number(process.env.PORT) || 8080;

const server = createApp().listen(port, () => {
  console.log(`christina-art ${appVersion()} listening on port ${port}`);
});

/* In the container this is process 1, which ignores a signal it has no handler
   for: without this, every rollout waited out the pod's grace period (300 s)
   and then killed it. Take no new requests, finish the open ones, exit. */
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    // A connection that never ends must not hold up the shutdown.
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
