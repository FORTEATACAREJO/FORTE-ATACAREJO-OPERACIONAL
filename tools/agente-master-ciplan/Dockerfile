FROM mcr.microsoft.com/playwright/python:v1.57.0-noble
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir playwright==1.57.0 psycopg[binary]==3.2.9
RUN python -m playwright install chrome
COPY runner.py serve.py operation_plan.py console.html test_console.py ./
COPY ciplan_login_check.py test_ciplan_login_check.py ./
COPY supplier_portal_login.py test_supplier_portal_login.py ./
COPY otp_bridge.py test_otp_bridge.py ./
COPY vault_tls.py test_vault_tls.py ./
COPY certs/supabase-prod-ca-2021.crt ./certs/
RUN openssl verify -check_ss_sig -CAfile certs/supabase-prod-ca-2021.crt certs/supabase-prod-ca-2021.crt
USER pwuser
RUN python -c "compile(open('serve.py').read(), 'serve.py', 'exec')" && python runner.py --self-test && python operation_plan.py && python test_console.py && python -m unittest test_ciplan_login_check test_supplier_portal_login test_otp_bridge test_vault_tls
CMD ["python", "serve.py"]
