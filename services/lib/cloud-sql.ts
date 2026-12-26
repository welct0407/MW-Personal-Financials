import type {Socket} from 'node:net';

export type Link = {stream: () => Socket; close: () => void};

/**
 * A link to the shared Cloud SQL server through Google's library: encrypted, and signed in as this service's own account
 * instead of with a password. The library is loaded only when it is used, so local and test runs never need it.
 */
export async function openCloudSql(instance: string): Promise<Link> {
  const {AuthTypes, Connector, IpAddressTypes} = await import('@google-cloud/cloud-sql-connector');
  const connector = new Connector(), close = () => connector.close();
  try {
    const {stream} = await connector.getOptions({instanceConnectionName: instance, ipType: IpAddressTypes.PUBLIC, authType: AuthTypes.IAM});
    return {stream, close};
  } catch (error) {
    close();
    throw error;
  }
}

type Attempt = {ready: Promise<void>; link?: Link; dropped?: true};
/**
 * Opens the link with the first request and shares it. One that failed is dropped, so a later request starts with a new
 * one: the library itself can wait for ever for an answer, or repeat an old failure.
 */
export function createDialer(open: () => Promise<Link>, timeoutMs: number) {
  let current: Attempt | undefined, latest: Link | undefined;
  function start(): Attempt {
    const attempt: Attempt = {ready: Promise.resolve()};
    const opening = open().then(link => {
      if (attempt.dropped) link.close(); else latest = attempt.link = link;
    });
    let timer: NodeJS.Timeout | undefined;
    const tooLate = new Promise<never>((_, reject) => {timer = setTimeout(() => reject(new Error('timeout opening the link to Cloud SQL')), timeoutMs)});
    attempt.ready = Promise.race([opening, tooLate]).finally(() => clearTimeout(timer));
    return attempt;
  }
  const drop = (attempt: Attempt) => {
    if (attempt.dropped) return;
    attempt.dropped = true;
    attempt.link?.close();
    if (current === attempt) current = undefined;
  };
  return {
    drop,
    use: (): Attempt => current ??= start(),
    /** For the pool, which asks only after a link was ready. A closed link gives a socket that fails, as the pool expects. */
    stream: (): Socket => {
      if (!latest) throw new Error('No link to Cloud SQL yet');
      return latest.stream();
    },
    close: () => {if (current) drop(current)},
  };
}
