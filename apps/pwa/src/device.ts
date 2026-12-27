import {type Device, DeviceProblem, type FormRecord, type Waiting} from './waiting.ts';

const NAME = 'mw-wallet', VERSION = 1;
const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)});
/** The database of this app in the browser. It is opened when it is first needed, and again when the browser has closed it. */
export function browserDevice(): Device {
  let opened: Promise<IDBDatabase> | null = null;
  const connect = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(NAME, VERSION);
      request.onupgradeneeded = () => {request.result.createObjectStore('form', {keyPath: 'uid'}); request.result.createObjectStore('waiting', {keyPath: 'transactionId'})};
      request.onsuccess = () => {
        const {result} = request, forget = () => {opened = null};
        // A newer version of the app in another tab goes first.
        result.onversionchange = () => {result.close(); forget()};
        result.onclose = forget;
        resolve(result);
      };
      request.onerror = () => reject(new DeviceProblem(request.error?.name === 'VersionError' ? 'newer' : 'unavailable', request.error));
      request.onblocked = () => reject(new DeviceProblem('unavailable'));
    });
    opened.catch(() => {opened = null});
    return opened;
  };
  /** Safari drops the connection of an app that was in the background, and says so only when it is used. */
  const begin = async (): Promise<IDBTransaction> => {
    const start = (database: IDBDatabase) => database.transaction(['form', 'waiting'], 'readwrite', {durability: 'strict'});
    try { return start(await connect()); } catch (error) {
      if (error instanceof DeviceProblem) throw error;
      opened = null;
      return start(await connect());
    }
  };
  return {
    change: async decide => {
      try {
        const work = await begin(), forms = work.objectStore('form'), entries = work.objectStore('waiting');
        const confirmed = new Promise<void>((resolve, reject) => {work.oncomplete = () => resolve(); work.onabort = () => reject(work.error); work.onerror = () => {}});
        confirmed.catch(() => {});
        try {
          const [[form = null], waiting] = await Promise.all([done<FormRecord[]>(forms.getAll()), done<Waiting[]>(entries.getAll())]);
          const write = decide({form, waiting});
          for (const id of write.remove ?? []) entries.delete(id);
          for (const entry of write.put ?? []) entries.put(entry);
          if (write.form !== undefined) forms.clear();
          if (write.form) forms.put(write.form);
          await confirmed;
          return write.result;
        } catch (error) {
          try { work.abort(); } catch { /* It has ended by itself. */ }
          throw error;
        }
      } catch (error) { throw error instanceof DeviceProblem ? error : new DeviceProblem('unavailable', error); }
    },
  };
}
export const device: Device = browserDevice();
