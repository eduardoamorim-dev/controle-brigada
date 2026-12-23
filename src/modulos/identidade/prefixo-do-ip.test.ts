import { describe, expect, it } from "vitest";
import { prefixoDoIp } from "./prefixo-do-ip";

describe("prefixoDoIp", () => {
  it("mantém IPv4", () => {
    expect(prefixoDoIp("203.0.113.7")).toBe("203.0.113.7");
  });

  it("endereços do mesmo /64 viram a mesma chave", () => {
    const esperado = "2001:db8:1:2::/64";
    for (const ip of [
      "2001:db8:1:2::1",
      "2001:0DB8:0001:0002:ffff:ffff:ffff:ffff",
      "2001:db8:1:2:aaaa::%eth0",
    ]) {
      expect(prefixoDoIp(ip)).toBe(esperado);
    }
    expect(prefixoDoIp("2001:db8:1:3::1")).not.toBe(esperado);
    expect(prefixoDoIp("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(prefixoDoIp("::1")).toBe("0:0:0:0::/64");
  });

  it("IPv4 mapeado em IPv6 vira IPv4", () => {
    expect(prefixoDoIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(prefixoDoIp("::FFFF:cb00:7107")).toBe("203.0.113.7");
    expect(prefixoDoIp("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("o que não é endereço cai em um balde só", () => {
    expect(prefixoDoIp("abc")).toBe("desconhecido");
    expect(prefixoDoIp("")).toBe("desconhecido");
  });
});
