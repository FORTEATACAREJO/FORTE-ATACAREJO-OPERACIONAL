import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import vault_tls


class VaultTLS(unittest.TestCase):
    def test_pinned_vendor_certificate_is_valid(self):
        self.assertEqual(vault_tls.validated_ca_path(), str(vault_tls.CA_PATH))

    def test_missing_and_corrupt_ca_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            cert = Path(directory) / 'ca.pem'
            with self.assertRaises(vault_tls.VaultCAError):
                vault_tls.validated_ca_path(cert)
            cert.write_text(vault_tls.CA_PATH.read_text().replace('MIID', 'NIID', 1))
            with self.assertRaises(vault_tls.VaultCAError):
                vault_tls.validated_ca_path(cert)
            cert.write_text(vault_tls.CA_PATH.read_text() * 2)
            with self.assertRaises(vault_tls.VaultCAError):
                vault_tls.validated_ca_path(cert)

    def test_not_yet_valid_and_expired_fail_closed(self):
        for instant in (0, 4102444800):
            with self.assertRaises(vault_tls.VaultCAError):
                vault_tls.validated_ca_path(now=instant)

    def test_project_host_and_port_are_checked(self):
        env = {'CIPLAN_VAULT_HOST': 'aws-0-test.pooler.supabase.com',
               'CIPLAN_VAULT_USER': 'worker.' + vault_tls.PROJECT_REF,
               'CIPLAN_VAULT_PASSWORD': 'fixture'}
        with patch.dict(os.environ, {'PGSSLMODE': 'require', 'PGPORT': '6543', 'PGSSLROOTCERT': '/tmp/untrusted'}):
            options = vault_tls.vault_connection_options(env)
        self.assertEqual(options['sslmode'], 'verify-full')
        self.assertEqual(options['sslrootcert'], str(vault_tls.CA_PATH))
        self.assertEqual(options['port'], 5432)
        self.assertEqual(vault_tls.endpoint_kind(env['CIPLAN_VAULT_HOST']), 'SHARED_SESSION_POOLER')
        self.assertEqual(vault_tls.endpoint_kind('db.' + vault_tls.PROJECT_REF + '.supabase.co'), 'DIRECT')
        with self.assertRaises(KeyError):
            vault_tls.vault_connection_options({**env, 'CIPLAN_VAULT_USER': 'worker.outroprojeto'})
        with self.assertRaises(KeyError):
            vault_tls.vault_connection_options({**env, 'CIPLAN_VAULT_HOST': 'supabase.com.example.test'})


if __name__ == '__main__':
    unittest.main()
