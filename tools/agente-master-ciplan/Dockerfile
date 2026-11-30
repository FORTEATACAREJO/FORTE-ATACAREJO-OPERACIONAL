FROM mcr.microsoft.com/playwright/python:v1.57.0-noble
WORKDIR /app
RUN pip install --no-cache-dir playwright==1.57.0 psycopg[binary]==3.2.9
COPY runner.py serve.py operation_plan.py ./
USER pwuser
RUN python runner.py --self-test && python operation_plan.py
CMD ["python", "serve.py"]
