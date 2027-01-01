import type { LocalAuth } from './core.js';
import type { AccountLinker } from './link.js';
import { LocalAuthError } from './types.js';

export const LOCAL_AUTH_CLI_USAGE = `Commands:
  setup-code                            print a one-time code for creating the first administrator
  reset-admin <email>                   print a password reset link for an administrator
  link-org <issuer> <org-id>            attach the local organization to the organization of an identity provider
  link-account <email> <issuer> <sub>   attach a local account to a person at an identity provider`;

/**
 * 供产品的命令行入口调用，返回退出码。结果里有一次性码：print 应直接写到终端（process.stdout），不要接到日志库。
 * auth 只在 local 方式下有；linker 任何方式下都可用。
 */
export async function runLocalAuthCli(argv: string[], deps: { auth?: LocalAuth; linker?: AccountLinker; print: (line: string) => void }): Promise<number> {
  const { auth, linker, print } = deps;
  const [command, ...args] = argv;
  const need = (n: number) => args.length === n && args.every((a) => a.length > 0);
  try {
    if (command === 'setup-code' && need(0) && auth) {
      const c = await auth.issueSetupCode();
      print(`Open this link to create the first administrator (valid until ${c.expiresAt.toISOString()}, works once):\n${c.url}`);
    } else if (command === 'reset-admin' && need(1) && auth) {
      const c = await auth.issueAdminResetLink(args[0]!);
      print(`Open this link to choose a new password (valid until ${c.expiresAt.toISOString()}, works once):\n${c.url}`);
    } else if (command === 'link-org' && need(2) && linker) {
      print(`Linked organization ${(await linker.linkOrg({ issuer: args[0]!, gateOrgId: args[1]! })).orgId}`);
    } else if (command === 'link-account' && need(3) && linker) {
      print(`Linked user ${(await linker.linkAccount({ email: args[0]!, issuer: args[1]!, sub: args[2]! })).userId}`);
    } else {
      if ((command === 'setup-code' || command === 'reset-admin') && !auth) print('This command only works when the login mode is "local".');
      print(LOCAL_AUTH_CLI_USAGE);
      return 2;
    }
    return 0;
  } catch (e) {
    if (!(e instanceof LocalAuthError)) throw e;
    print(`Failed: ${e.code}`);
    return 1;
  }
}
