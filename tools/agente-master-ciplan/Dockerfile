FROM mcr.microsoft.com/playwright/python:v1.57.0-noble
WORKDIR /app
RUN pip install --no-cache-dir playwright==1.57.0
COPY runner.py serve.py ./
USER pwuser
RUN python runner.py --self-test
CMD ["python", "serve.py"]
