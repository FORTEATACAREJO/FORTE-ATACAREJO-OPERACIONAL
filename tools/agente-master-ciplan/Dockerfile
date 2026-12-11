FROM mcr.microsoft.com/playwright/python:v1.57.0-noble
WORKDIR /app
RUN pip install --no-cache-dir playwright==1.57.0 psycopg[binary]==3.2.9
RUN python -m playwright install chrome
COPY runner.py serve.py operation_plan.py console.html test_console.py ./
COPY otp_login.py test_otp_login.py ./
COPY gmail_otp_mailbox.py test_gmail_otp_mailbox.py ./
COPY ciplan_login_check.py test_ciplan_login_check.py ./
COPY supplier_portal_login.py test_supplier_portal_login.py ./
COPY otp_bridge.py test_otp_bridge.py ./
USER pwuser
RUN python -c "compile(open('serve.py').read(), 'serve.py', 'exec')" && python runner.py --self-test && python operation_plan.py && python test_console.py && python -m unittest test_otp_login test_gmail_otp_mailbox test_ciplan_login_check test_supplier_portal_login test_otp_bridge
CMD ["python", "serve.py"]
