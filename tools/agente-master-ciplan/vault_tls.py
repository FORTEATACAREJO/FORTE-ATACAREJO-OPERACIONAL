"""Trust the reviewed Supabase CA for PostgreSQL connections only."""
import hashlib
import re
import ssl
import time
from pathlib import Path


CA_PATH = Path(__file__).resolve().parent / 'certs' / 'supabase-prod-ca-2021.crt'
CA_SHA256 = '807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa'
PROJECT_REF = 'gtwecfyffjszghnvtlzr'
PORT = 5432


class VaultCAError(RuntimeError):
    """The configured root has not passed validation."""


def validated_ca_path(path=CA_PATH, *, now=None):
    try:
        pem = path.read_text(encoding='ascii').strip()
        if not re.fullmatch(r'-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----', pem):
            raise ValueError('PEM inválido')
        der = ssl.PEM_cert_to_DER_cert(pem)
        if hashlib.sha256(der).hexdigest() != CA_SHA256:
            raise ValueError('CA divergente')
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.load_verify_locations(cadata=pem)
        cert, = (cert for cert in context.get_ca_certs()
                 if cert['serialNumber'] == '6CBC4CA1DEB63F692D0A2024C67289C2D13D54F6')
        instant = time.time() if now is None else now
        if not ssl.cert_time_to_seconds(cert['notBefore']) <= instant < ssl.cert_time_to_seconds(cert['notAfter']):
            raise ValueError('CA fora da validade')
    except (OSError, ValueError, KeyError):
        raise VaultCAError('CA do Supabase ausente, ilegível, inválida ou vencida.') from None
    return str(path)


def endpoint_kind(host):
    host = host.strip().lower().rstrip('.')
    if host == f'db.{PROJECT_REF}.supabase.co':
        return 'DIRECT'
    if re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*\.pooler\.supabase\.com', host):
        return 'SHARED_SESSION_POOLER'
    return 'OUTRO' if host else 'NAO_CONFIGURADO'


def vault_connection_options(environment):
    host = environment['CIPLAN_VAULT_HOST']
    user = environment['CIPLAN_VAULT_USER']
    kind = endpoint_kind(host)
    if kind not in {'DIRECT', 'SHARED_SESSION_POOLER'}:
        raise KeyError('Endpoint do Cofre não reconhecido.')
    if kind == 'SHARED_SESSION_POOLER' and not user.endswith('.' + PROJECT_REF):
        raise KeyError('Projeto do pooler não corresponde ao Cofre.')
    return {
        'host': host,
        'port': PORT,
        'dbname': 'postgres',
        'user': user,
        'password': environment['CIPLAN_VAULT_PASSWORD'],
        'sslmode': 'verify-full',
        'gssencmode': 'disable',
        'sslrootcert': validated_ca_path(),
        'connect_timeout': 8,
    }
